import { create } from 'zustand';
import type { RepoState, IRepository } from '../types';

export const useRepoStore = create<RepoState>()((set) => ({
  repositories: [],
  selectedRepo: null,
  isLoading: false,

  setRepositories: (repos: IRepository[]) => set({ repositories: repos }),
  setSelectedRepo: (repo: IRepository | null) => set({ selectedRepo: repo }),
  setLoading: (loading: boolean) => set({ isLoading: loading }),

  addRepository: (repo: IRepository) =>
    set((state) => ({ repositories: [repo, ...state.repositories] })),

  removeRepository: (id: string) =>
    set((state) => ({
      repositories: state.repositories.filter((r) => r._id !== id),
      selectedRepo: state.selectedRepo?._id === id ? null : state.selectedRepo,
    })),

  updateRepositoryStatus: (id: string, updates: Partial<IRepository>) =>
    set((state) => ({
      repositories: state.repositories.map((r) =>
        r._id === id ? { ...r, ...updates } : r
      ),
      selectedRepo:
        state.selectedRepo?._id === id
          ? { ...state.selectedRepo, ...updates }
          : state.selectedRepo,
    })),
}));
