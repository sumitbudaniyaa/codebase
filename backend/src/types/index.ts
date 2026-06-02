import { Request } from 'express';
import { Document, Types } from 'mongoose';

export interface IUser extends Document {
  _id: Types.ObjectId;
  name: string;
  email: string;
  password: string;
  repositories: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidate: string): Promise<boolean>;
}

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

export interface IRepository extends Document {
  _id: Types.ObjectId;
  name: string;
  description: string;
  githubUrl: string | null;
  uploadType: 'github' | 'zip';
  status: 'pending' | 'indexing' | 'indexed' | 'failed';
  owner: Types.ObjectId;
  fileCount: number;
  errorMessage: string | null;
  localPath: string | null;
  report: string | null;
  indexedAt: Date | null;
  tokenCount: number;
  generationTimeMs: number;
  statusMessage: string | null;
  clonePercent: number | null;
  metrics: RepoMetrics | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthRequest extends Request {
  user?: IUser;
}

export interface ReportResult {
  file_count: number;
  report: string;
  token_count: number;
  generation_time_ms: number;
  metrics?: RepoMetrics | null;
}
