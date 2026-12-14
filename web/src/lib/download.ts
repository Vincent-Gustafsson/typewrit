import { apiBytes } from './api';

async function save(path: string, name: string) {
  const bytes = await apiBytes(path);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name.replace(/[\\/:*?"<>|]+/g, '-')}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const downloadZip = (projectId: string, name: string) => save(`/projects/${projectId}/zip`, name);

export const downloadMyData = () => save('/me/export', `typewrit data ${new Date().toISOString().slice(0, 10)}`);
