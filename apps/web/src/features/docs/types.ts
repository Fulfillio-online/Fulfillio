export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type CodeLang = 'curl' | 'javascript' | 'php' | 'python';

export type AuthType = 'API_KEY' | 'JWT_OR_API_KEY' | 'JWT' | 'PUBLIC';

export interface EndpointParam {
  name: string;
  in: 'path' | 'query' | 'body' | 'header';
  type: string;
  required?: boolean;
  description: string;
  example?: string;
}

export interface ApiEndpointDoc {
  id: string;
  category: string;
  method: HttpMethod;
  path: string;
  title: string;
  summary: string;
  auth: AuthType;
  badge?: string;
  multipartFileField?: string;
  params?: EndpointParam[];
  requestBody?: Record<string, any>;
  responseExample: Record<string, any>;
  errorExample?: Record<string, any>;
  notes?: string[];
}

export interface ApiCategoryDoc {
  id: string;
  title: string;
  description: string;
  endpoints: ApiEndpointDoc[];
}

export interface WebhookEventDoc {
  event: string;
  category: 'Orders' | 'Inventory' | 'Billing' | 'System';
  title: string;
  description: string;
  payload: Record<string, any>;
}

export interface OrderStatusDoc {
  status: string;
  label: string;
  tone: 'emerald' | 'amber' | 'rose' | 'indigo' | 'slate' | 'orange';
  description: string;
}

export interface ErrorCodeDoc {
  code: number;
  name: string;
  description: string;
  resolution: string;
}
