export type ConnectionMethod = 'oauth' | 'api_key';

export type InferenceProvider = {
  id: string;
  name: string;
  oauthName?: string;
  methods: ConnectionMethod[];
  connection?: ConnectionMethod | 'environment';
  models: string[];
};

export type InferencePrompt = {
  id: string;
  type: 'secret' | 'text' | 'manual_code' | 'select';
  message: string;
  options?: { id: string; label: string }[];
};

export type InferenceLogin = {
  id: string;
  provider: string;
  method: ConnectionMethod;
  message: string;
  prompt?: InferencePrompt;
  url?: string;
  deviceCode?: { code: string; url: string };
};

export type InferenceSnapshot = {
  ready: boolean;
  configured: boolean;
  providers: InferenceProvider[];
  login?: InferenceLogin;
  error?: string;
};

export const initialInference: InferenceSnapshot = {
  ready: false,
  configured: false,
  providers: [],
};

export type InferenceAction =
  | { action: 'connect'; provider: string; method: ConnectionMethod }
  | { action: 'answer'; id: string; prompt: string; answer: string }
  | { action: 'cancel'; id: string }
  | { action: 'disconnect'; provider: string };

export interface InferenceService {
  subscribe(listener: () => void): () => void;
  getSnapshot(): InferenceSnapshot;
  dispatch(action: InferenceAction): Promise<void>;
}
