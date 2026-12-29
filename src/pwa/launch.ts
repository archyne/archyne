/**
 * Files the operating system hands the installed app.
 *
 * Installed, Archyne is registered for `.mmd` (`file_handlers` in the
 * manifest), so double-clicking one opens it here. The browser passes a
 * `FileSystemFileHandle`, the same kind the Open dialog returns, so Save
 * writes back to that file rather than downloading a copy. With the app
 * already open the files arrive in that window (`launch_handler`), each in a
 * tab of its own.
 */
import { readPicked } from "../files";
import { placeOpened, shouldOpenInNewDoc } from "../documents";
import { toastError } from "../toast";

interface LaunchParams {
  files: FileSystemHandle[];
}
interface LaunchQueue {
  setConsumer(consumer: (params: LaunchParams) => void): void;
}

export function consumeLaunchedFiles(): void {
  const queue = (window as unknown as { launchQueue?: LaunchQueue }).launchQueue;
  if (!queue) return;
  queue.setConsumer((params) => void openLaunched(params.files));
}

export async function openLaunched(handles: FileSystemHandle[]): Promise<void> {
  let first = true;
  for (const handle of handles) {
    if (handle.kind !== "file") continue;
    const fileHandle = handle as FileSystemFileHandle;
    try {
      const read = await readPicked(await fileHandle.getFile());
      const { openAsMermaid } = await import("../importFile");
      const opened = await openAsMermaid({
        name: fileHandle.name,
        path: null,
        handle: fileHandle,
        ...read,
      });
      // The first beside the user's work when there is any; every further
      // one beside the first, rather than over it.
      await placeOpened(opened, { newDoc: !first || shouldOpenInNewDoc() });
      first = false;
    } catch (err) {
      toastError("toast.openFailed", err);
    }
  }
}
