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

// "Download project (.zip)": sources and uploads, as they are now
export const downloadZip = (projectId: string, name: string) => save(`/projects/${projectId}/zip`, name);

// "Download my data": your account, projects and what we logged about you
export const downloadMyData = () => save('/me/export', `typewrit data ${new Date().toISOString().slice(0, 10)}`);
