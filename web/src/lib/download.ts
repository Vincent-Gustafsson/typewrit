import { apiBytes } from './api';

// "Download project (.zip)": sources and uploads, as they are now
export async function downloadZip(projectId: string, name: string) {
  const bytes = await apiBytes(`/projects/${projectId}/zip`);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name.replace(/[\\/:*?"<>|]+/g, '-')}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
