import api from './api';
import type { IUser } from '../types';

interface AuthResponse {
  token: string;
  user: IUser;
}

export const authService = {
  register: async (data: { name: string; email: string; password: string }): Promise<AuthResponse> => {
    const res = await api.post('/auth/register', data);
    return res.data;
  },

  login: async (data: { email: string; password: string }): Promise<AuthResponse> => {
    const res = await api.post('/auth/login', data);
    return res.data;
  },

  getMe: async (): Promise<{ user: IUser }> => {
    const res = await api.get('/auth/me');
    return res.data;
  },

};
