// Android asks for a destination with its document picker and reads bounded chunks.
declare global {
  interface Window {
    questFitReadExport?: (offset: number) => string;
    questFitFinishExport?: () => void;
  }
}
export async function saveDeviceFile(blob: Blob, name: string) {
  if (navigator.userAgent.includes("QuestFitAndroid/")) {
    if (window.questFitReadExport) throw new Error("Finish the current export first.");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    window.questFitReadExport = offset => btoa(String.fromCharCode(...bytes.subarray(offset, offset + 32768)));
    window.questFitFinishExport = () => {
      delete window.questFitReadExport;
      delete window.questFitFinishExport;
    };
    location.href = "questfit-export://save?name=" + encodeURIComponent(name);
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
