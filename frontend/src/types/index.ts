export type RepoStatus = 'pending' | 'indexing' | 'indexed' | 'failed';
export type UploadType = 'github' | 'zip';

export interface RepoMetrics {
  total_lines: number;
  language_breakdown: Record<string, number>;
  file_count: number;
  security_score: number;
  quality_score: number;
  documentation_score: number;
  test_coverage_score: number;
  complexity: 'low' | 'medium' | 'high';
  maintainability: 'low' | 'medium' | 'high';
  key_risks: string[];
  strengths: string[];
  summary: string;
}

export interface IUser {
  _id: string;
  name: string;
  email: string;
}

export interface IRepository {
  _id: string;
  name: string;
  githubUrl: string | null;
  uploadType: UploadType;
  status: RepoStatus;
  description?: string;
  fileCount: number;
  errorMessage: string | null;
  localPath: string | null;
  indexedAt: string | null;
  tokenCount: number;
  generationTimeMs: number;
  statusMessage: string | null;
  clonePercent: number | null;
  metrics: RepoMetrics | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthState {
  user: IUser | null;
  token: string | null;
  isAuthenticated: boolean;
  setAuth: (user: IUser, token: string) => void;
  logout: () => void;
  updateUser: (user: IUser) => void;
}

export interface RepoState {
  repositories: IRepository[];
  selectedRepo: IRepository | null;
  isLoading: boolean;
  setRepositories: (repos: IRepository[]) => void;
  setSelectedRepo: (repo: IRepository | null) => void;
  setLoading: (loading: boolean) => void;
  addRepository: (repo: IRepository) => void;
  removeRepository: (id: string) => void;
  updateRepositoryStatus: (id: string, updates: Partial<IRepository>) => void;
}

