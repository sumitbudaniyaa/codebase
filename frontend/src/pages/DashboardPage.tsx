import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, GitBranch, Loader2, Trash2, AlertCircle } from 'lucide-react';
import { useRepos, useDeleteRepo } from '../hooks/useRepos';
import { useRepoStore } from '../store/repoStore';
import { useAuthStore } from '../store/authStore';
import AddRepoModal from '../components/AddRepoModal';
import StatusBadge from '../components/StatusBadge';

function getTimeOfDay(): string {
  const h = new Date().getHours();
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  return 'evening';
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const repositories = useRepoStore((s) => s.repositories);
  const { isLoading, error } = useRepos();
  const { mutate: deleteRepo } = useDeleteRepo();
  const [showAddModal, setShowAddModal] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDelete = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!confirm('Delete this repository and its generated report?')) return;
    setDeletingId(id);
    deleteRepo(id, { onSettled: () => setDeletingId(null) });
  };

  return (
    <div className="h-full overflow-y-auto bg-black">
      <div className="max-w-5xl mx-auto px-6 py-10">
        <div className="flex items-start justify-between mb-10">
          <div>
            <h1 className="text-2xl font-semibold text-white">
              Good {getTimeOfDay()}, {user?.name?.split(' ')[0]}
            </h1>
            <p className="text-gray-500 text-sm mt-1">
              {repositories.length === 0
                ? 'Add your first repository to get started'
                : `${repositories.length} ${repositories.length === 1 ? 'repository' : 'repositories'} in your workspace`}
            </p>
          </div>
          <button
            onClick={() => setShowAddModal(true)}
            className="btn-primary flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Add Repository
          </button>
        </div>

        {isLoading && (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-5 h-5 text-gray-600 animate-spin" />
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-3">
            <AlertCircle className="w-4 h-4 shrink-0" />
            Failed to load repositories
          </div>
        )}

        {!isLoading && repositories.length === 0 && (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-16 h-16 rounded-2xl bg-gray-900 border border-gray-800 flex items-center justify-center mb-4">
              <GitBranch className="w-7 h-7 text-gray-700" />
            </div>
            <h3 className="text-lg font-medium text-white mb-2">No repositories yet</h3>
            <p className="text-gray-500 text-sm mb-6 max-w-xs">
              Add a GitHub repository or upload a ZIP to generate enterprise documentation.
            </p>
            <button onClick={() => setShowAddModal(true)} className="btn-primary">
              Add your first repository
            </button>
          </div>
        )}

        {!isLoading && repositories.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {repositories.map((repo) => (
              <div
                key={repo._id}
                onClick={() => navigate(`/repos/${repo._id}`)}
                className="card p-5 cursor-pointer hover:border-gray-700 transition-all duration-150 group animate-fade-in"
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-gray-800 flex items-center justify-center shrink-0">
                      <GitBranch className="w-4 h-4 text-gray-400" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-medium text-white truncate group-hover:text-gray-100">
                        {repo.name}
                      </h3>
                      <p className="text-xs text-gray-600">
                        {repo.uploadType === 'github' ? 'GitHub' : 'ZIP Upload'}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={(e) => handleDelete(e, repo._id)}
                    className="opacity-0 group-hover:opacity-100 text-gray-700 hover:text-red-400 transition-all p-1"
                    disabled={deletingId === repo._id}
                  >
                    {deletingId === repo._id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {repo.description && (
                  <p className="text-xs text-gray-500 mb-3 line-clamp-2">{repo.description}</p>
                )}

                <div className="flex items-center justify-between">
                  <StatusBadge status={repo.status} />
                  {repo.fileCount > 0 && (
                    <span className="text-xs text-gray-600">{repo.fileCount} files</span>
                  )}
                </div>
              </div>
            ))}

            <div
              onClick={() => setShowAddModal(true)}
              className="border-2 border-dashed border-gray-800 rounded-xl p-5 cursor-pointer
                         hover:border-gray-700 hover:bg-gray-950 transition-all duration-150
                         flex flex-col items-center justify-center gap-2 min-h-[120px]"
            >
              <Plus className="w-5 h-5 text-gray-700" />
              <span className="text-xs text-gray-600">Add repository</span>
            </div>
          </div>
        )}
      </div>

      {showAddModal && <AddRepoModal onClose={() => setShowAddModal(false)} />}
    </div>
  );
}
