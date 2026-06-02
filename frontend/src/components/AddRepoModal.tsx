import { useState, useRef } from 'react';
import { X, Github, Upload, Loader2, CheckCircle } from 'lucide-react';
import { useAddGithubRepo, useUploadZipRepo } from '../hooks/useRepos';
import { useNavigate } from 'react-router-dom';
import type { AxiosError } from 'axios';

interface Props {
  onClose: () => void;
}

export default function AddRepoModal({ onClose }: Props) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<'github' | 'zip'>('github');
  const [githubUrl, setGithubUrl] = useState('');
  const [repoName, setRepoName] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { mutate: addGithub, isPending: isAddingGithub, error: githubErr } = useAddGithubRepo();
  const { mutate: uploadZip, isPending: isUploading, error: uploadErr } = useUploadZipRepo();

  const handleGithubSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!githubUrl.trim()) return;

    addGithub(
      { githubUrl: githubUrl.trim(), name: repoName.trim(), description: description.trim() },
      {
        onSuccess: (repo) => {
          onClose();
          navigate(`/repos/${repo._id}`);
        },
      }
    );
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      setFile(selected);
      if (!repoName) {
        setRepoName(selected.name.replace('.zip', ''));
      }
    }
  };

  const handleZipSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);
    formData.append('name', repoName || file.name.replace('.zip', ''));
    formData.append('description', description);

    uploadZip(
      {
        formData,
        onProgress: (evt) => {
          if (evt.total) {
            setUploadProgress(Math.round((evt.loaded / evt.total) * 100));
          }
        },
      },
      {
        onSuccess: (repo) => {
          onClose();
          navigate(`/repos/${repo._id}`);
        },
      }
    );
  };

  const isPending = isAddingGithub || isUploading;
  const errorMsg =
    (githubErr as AxiosError<{ message: string }>)?.response?.data?.message ||
    (uploadErr as AxiosError<{ message: string }>)?.response?.data?.message;

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in">
      <div className="bg-gray-925 border border-gray-800 rounded-2xl w-full max-w-lg animate-slide-up">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800">
          <h2 className="text-sm font-semibold text-white">Add Repository</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex border-b border-gray-800">
          <button
            onClick={() => setTab('github')}
            className={`flex-1 flex items-center justify-center gap-2 py-3 text-sm font-medium transition-colors
              ${tab === 'github' ? 'text-white border-b-2 border-white' : 'text-gray-500 hover:text-gray-300'}`}
          >
            <Github className="w-4 h-4" />
            GitHub URL
          </button>
          <button
            onClick={() => setTab('zip')}
            className={`flex-1 flex items-center justify-center gap-2 py-3 text-sm font-medium transition-colors
              ${tab === 'zip' ? 'text-white border-b-2 border-white' : 'text-gray-500 hover:text-gray-300'}`}
          >
            <Upload className="w-4 h-4" />
            Upload ZIP
          </button>
        </div>

        <div className="p-6">
          {tab === 'github' ? (
            <form onSubmit={handleGithubSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1.5">
                  GitHub Repository URL <span className="text-red-400">*</span>
                </label>
                <input
                  type="url"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  placeholder="https://github.com/owner/repo"
                  className="input-field"
                  required
                  disabled={isPending}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1.5">
                  Name <span className="text-gray-600">(optional)</span>
                </label>
                <input
                  type="text"
                  value={repoName}
                  onChange={(e) => setRepoName(e.target.value)}
                  placeholder="Auto-detected from URL"
                  className="input-field"
                  disabled={isPending}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1.5">
                  Description <span className="text-gray-600">(optional)</span>
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Brief description"
                  className="input-field"
                  disabled={isPending}
                />
              </div>

              {errorMsg && <p className="text-red-400 text-xs">{errorMsg}</p>}

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={onClose} className="btn-ghost flex-1" disabled={isPending}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary flex-1 flex items-center justify-center gap-2"
                  disabled={isPending}
                >
                  {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {isPending ? 'Cloning...' : 'Add Repository'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleZipSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1.5">
                  ZIP File <span className="text-red-400">*</span>
                </label>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors
                    ${file ? 'border-gray-600 bg-gray-800/50' : 'border-gray-800 hover:border-gray-700'}`}
                >
                  {file ? (
                    <div className="flex items-center justify-center gap-2">
                      <CheckCircle className="w-4 h-4 text-green-400" />
                      <span className="text-sm text-gray-300">{file.name}</span>
                      <span className="text-xs text-gray-600">
                        ({(file.size / 1024 / 1024).toFixed(1)} MB)
                      </span>
                    </div>
                  ) : (
                    <div>
                      <Upload className="w-6 h-6 text-gray-600 mx-auto mb-2" />
                      <p className="text-sm text-gray-500">Click to select ZIP file</p>
                      <p className="text-xs text-gray-700 mt-1">Max 500MB</p>
                    </div>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".zip"
                  onChange={handleFileChange}
                  className="hidden"
                  disabled={isPending}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1.5">
                  Name <span className="text-gray-600">(optional)</span>
                </label>
                <input
                  type="text"
                  value={repoName}
                  onChange={(e) => setRepoName(e.target.value)}
                  placeholder="Repository name"
                  className="input-field"
                  disabled={isPending}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1.5">
                  Description <span className="text-gray-600">(optional)</span>
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Brief description"
                  className="input-field"
                  disabled={isPending}
                />
              </div>

              {isUploading && uploadProgress > 0 && (
                <div>
                  <div className="flex justify-between text-xs text-gray-500 mb-1">
                    <span>Uploading...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="w-full bg-gray-800 rounded-full h-1">
                    <div
                      className="bg-white h-1 rounded-full transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {errorMsg && <p className="text-red-400 text-xs">{errorMsg}</p>}

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={onClose} className="btn-ghost flex-1" disabled={isPending}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary flex-1 flex items-center justify-center gap-2"
                  disabled={isPending || !file}
                >
                  {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {isPending ? 'Uploading...' : 'Upload Repository'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
