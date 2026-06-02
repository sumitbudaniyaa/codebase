import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { useRepoStore } from '../store/repoStore';
import { useRepos } from '../hooks/useRepos';
import AddRepoModal from './AddRepoModal';
import { Code2, Plus, LogOut, GitBranch } from 'lucide-react';
import type { RepoStatus } from '../types';

const statusDot = (status: RepoStatus) => {
  const colors: Record<RepoStatus, string> = {
    indexed: 'bg-green-400',
    indexing: 'bg-yellow-400 animate-pulse',
    pending: 'bg-gray-600 animate-pulse',
    failed: 'bg-red-400',
  };
  return <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${colors[status] ?? 'bg-gray-600'}`} />;
};

export default function Sidebar() {
  const navigate = useNavigate();
  const { repoId } = useParams<{ repoId: string }>();
  const { user, logout } = useAuthStore();
  const repositories = useRepoStore((s) => s.repositories);
  const [showAddModal, setShowAddModal] = useState(false);

  useRepos();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <>
      <aside className="w-56 bg-gray-950 border-r border-gray-800 flex flex-col shrink-0">
        <div className="px-4 py-4 border-b border-gray-800">
          <Link to="/dashboard" className="flex items-center gap-2">
            <Code2 className="w-5 h-5 text-white" />
            <span className="text-sm font-semibold text-white tracking-tight">Codebase AI</span>
          </Link>
        </div>

        <div className="flex-1 overflow-y-auto py-3">
          <div className="px-3 mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-gray-600 uppercase tracking-wider">
              Repositories
            </span>
            <button
              onClick={() => setShowAddModal(true)}
              className="p-0.5 text-gray-600 hover:text-white transition-colors rounded"
              title="Add repository"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {repositories.length === 0 && (
            <div className="px-3 py-4 text-center">
              <p className="text-xs text-gray-700">No repositories yet</p>
              <button
                onClick={() => setShowAddModal(true)}
                className="mt-2 text-xs text-gray-500 hover:text-white transition-colors"
              >
                + Add your first repo
              </button>
            </div>
          )}

          {repositories.map((repo) => {
            const isActive = repo._id === repoId;
            return (
              <div
                key={repo._id}
                onClick={() => navigate(`/repos/${repo._id}`)}
                className={`flex items-center gap-2.5 mx-2 px-3 py-2 rounded-lg cursor-pointer group
                  hover:bg-gray-800 transition-colors
                  ${isActive ? 'bg-gray-800' : ''}`}
              >
                {statusDot(repo.status)}
                <GitBranch className="w-3.5 h-3.5 text-gray-600 shrink-0" />
                <span
                  className={`text-sm truncate transition-colors
                    ${isActive ? 'text-white' : 'text-gray-400 group-hover:text-white'}`}
                >
                  {repo.name}
                </span>
              </div>
            );
          })}
        </div>

        <div className="px-3 py-3 border-t border-gray-800">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-gray-800 flex items-center justify-center text-xs font-medium text-gray-300 shrink-0">
              {user?.name?.[0]?.toUpperCase() ?? 'U'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-gray-300 truncate">{user?.name}</p>
              <p className="text-xs text-gray-600 truncate">{user?.email}</p>
            </div>
            <button
              onClick={handleLogout}
              className="text-gray-600 hover:text-white transition-colors"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {showAddModal && <AddRepoModal onClose={() => setShowAddModal(false)} />}
    </>
  );
}
