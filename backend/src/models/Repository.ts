import mongoose, { Schema, Model } from 'mongoose';
import { IRepository } from '../types';

const repositorySchema = new Schema<IRepository>(
  {
    name: { type: String, required: [true, 'Repository name is required'], trim: true },
    description: { type: String, trim: true, default: '' },
    githubUrl: { type: String, trim: true, default: null },
    uploadType: { type: String, enum: ['github', 'zip'], required: true },
    status: {
      type: String,
      enum: ['pending', 'indexing', 'indexed', 'failed'],
      default: 'pending',
    },
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    fileCount: { type: Number, default: 0 },
    errorMessage: { type: String, default: null },
    localPath: { type: String, default: null },
    report: { type: String, default: null },
    indexedAt: { type: Date, default: null },
    tokenCount: { type: Number, default: 0 },
    generationTimeMs: { type: Number, default: 0 },
    statusMessage: { type: String, default: null },
    clonePercent: { type: Number, default: null },
    metrics: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

repositorySchema.index({ owner: 1, createdAt: -1 });

const Repository: Model<IRepository> = mongoose.model<IRepository>('Repository', repositorySchema);
export default Repository;
