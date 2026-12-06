export const mockChangelogs = new Map();
export const mockGraphResponses = new Map();
export const mockCustomGraphResponses = new Map();

export function resetMocks() {
  mockChangelogs.clear();
  mockGraphResponses.clear();
  mockCustomGraphResponses.clear();
}

export const route = (strings, ...values) =>
  strings.reduce((acc, part, idx) => acc + part + (values[idx] ?? ''), '');

const api = {
  asUser: () => ({
    requestJira: async (url) => {
      const m = String(url).match(/\/issue\/([A-Z0-9]+-\d+)\/changelog/i);
      if (m) {
        const key = m[1].toUpperCase();
        const entry = mockChangelogs.get(key);
        if (typeof entry === 'number') {
          return { ok: false, status: entry, json: async () => ({}) };
        }
        return { ok: true, status: 200, json: async () => ({ values: entry ?? [] }) };
      }
      if (String(url).includes('/_edge/tenant_info')) {
        return { ok: true, status: 200, json: async () => ({ cloudId: 'test-cloud-id' }) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    },
    requestTeamworkGraph: async (query, variables) => {
      if (String(query).includes('echo')) {
        return { ok: true, status: 200, json: async () => ({ data: { echo: 'paper trail' } }) };
      }
      if (String(query).includes('customQuery')) {
        const key = variables?.queryParams?.id ?? 'default';
        const resp = mockCustomGraphResponses.get(key) ?? {
          data: { customQuery: { edges: [] } },
        };
        return { ok: true, status: 200, json: async () => resp };
      }
      const key = variables?.id ?? 'default';
      const resp = mockGraphResponses.get(key) ?? {
        data: { jiraWorkItemLinkedExternalPullRequests: { edges: [] } },
      };
      return { ok: true, status: 200, json: async () => resp };
    },
  }),
};

export default api;
