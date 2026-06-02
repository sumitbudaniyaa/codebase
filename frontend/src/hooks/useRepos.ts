import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { repoService } from '../services/repoService';
import { useRepoStore } from '../store/repoStore';
import { useEffect } from 'react';
import type { IRepository } from '../types';
import type { AxiosProgressEvent } from 'axios';

export const useRepos = () => {
  const setRepositories = useRepoStore((s) => s.setRepositories);

  const query = useQuery({
    queryKey: ['repos'],
    queryFn: repoService.list,
  });

  useEffect(() => {
    if (query.data) setRepositories(query.data);
  }, [query.data]);

  return query;
};

export const useRepo = (id?: string) => {
  return useQuery({
    queryKey: ['repo', id],
    queryFn: () => repoService.get(id!),
    enabled: !!id,
  });
};

export const useRepoStatus = (id?: string, enabled?: boolean) => {
  return useQuery({
    queryKey: ['repo-status', id],
    queryFn: () => repoService.getStatus(id!),
    enabled: !!id && enabled,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      // Poll every 3s when pending (clone phase shows live %) or indexing (stage messages)
      if (status === 'pending') return 3000;
      if (status === 'indexing') return 5000;
      return false;
    },
  });
};

export const useReport = (id?: string, enabled?: boolean) => {
  return useQuery({
    queryKey: ['report', id],
    queryFn: () => repoService.getReport(id!),
    enabled: !!id && enabled,
    staleTime: Infinity,
  });
};

export const useAddGithubRepo = () => {
  const queryClient = useQueryClient();
  const addRepository = useRepoStore((s) => s.addRepository);

  return useMutation({
    mutationFn: repoService.addGithub,
    onSuccess: (repo: IRepository) => {
      addRepository(repo);
      queryClient.invalidateQueries({ queryKey: ['repos'] });
    },
  });
};

export const useUploadZipRepo = () => {
  const queryClient = useQueryClient();
  const addRepository = useRepoStore((s) => s.addRepository);

  return useMutation({
    mutationFn: ({ formData, onProgress }: { formData: FormData; onProgress?: (evt: AxiosProgressEvent) => void }) =>
      repoService.uploadZip(formData, onProgress),
    onSuccess: (repo: IRepository) => {
      addRepository(repo);
      queryClient.invalidateQueries({ queryKey: ['repos'] });
    },
  });
};

export const useDeleteRepo = () => {
  const queryClient = useQueryClient();
  const removeRepository = useRepoStore((s) => s.removeRepository);

  return useMutation({
    mutationFn: repoService.delete,
    onSuccess: (_: void, id: string) => {
      removeRepository(id);
      queryClient.invalidateQueries({ queryKey: ['repos'] });
    },
  });
};

export const useRegenerateReport = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: repoService.regenerate,
    onSuccess: (_: void, id: string) => {
      queryClient.invalidateQueries({ queryKey: ['repo', id] });
      queryClient.invalidateQueries({ queryKey: ['repo-status', id] });
      queryClient.removeQueries({ queryKey: ['report', id] });
    },
  });
};

export const useChat = (repoId: string) => {
  return useMutation({
    mutationFn: ({ message, history }: { message: string; history: Array<{ role: string; content: string }> }) =>
      repoService.chat(repoId, message, history),
  });
};
