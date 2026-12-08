import { VideoProject } from '../types/project';
import { AppSettings } from '../types/settings';

/**
 * Storage Interface cho Datedit.
 * Phiên bản web dùng IndexedDB (`IndexedDbProjectStorage`).
 * Khi đóng gói desktop Windows với Tauri 2, chỉ cần triển khai
 * `TauriFsProjectStorage` theo đúng interface này.
 */
export interface ProjectStorageAdapter {
  listProjects(): Promise<VideoProject[]>;
  getProject(id: string): Promise<VideoProject | null>;
  saveProject(project: VideoProject): Promise<void>;
  renameProject(id: string, newName: string): Promise<VideoProject>;
  deleteProject(id: string): Promise<void>;
  saveProjectVideoBlob(
    projectId: string,
    blob: Blob
  ): Promise<{ ok: boolean; errorMessage?: string }>;
  getProjectVideoBlob(projectId: string): Promise<Blob | null>;
  getActiveProjectId(): Promise<string | null>;
  setActiveProjectId(id: string | null): Promise<void>;
  getSettings(): Promise<AppSettings | null>;
  saveSettings(settings: AppSettings): Promise<void>;
}

const DB_NAME = 'datedit_workspace_db';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_VIDEO_BLOBS = 'video_blobs';
const STORE_META = 'workspace_meta';
const ACTIVE_PROJECT_KEY = 'active_project_id';
const SETTINGS_KEY = 'app_settings';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Trình duyệt hiện tại không hỗ trợ IndexedDB.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_VIDEO_BLOBS)) {
        db.createObjectStore(STORE_VIDEO_BLOBS, { keyPath: 'projectId' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Không thể mở cơ sở dữ liệu IndexedDB.'));
  });
}

function runTx<T>(
  storeNames: string | string[],
  mode: IDBTransactionMode,
  executor: (tx: IDBTransaction) => IDBRequest<T>
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeNames, mode);
        let resultValue: T;
        let hasResult = false;

        try {
          const req = executor(tx);
          req.onsuccess = () => {
            resultValue = req.result;
            hasResult = true;
          };
          req.onerror = () => {
            reject(req.error ?? new Error('Lỗi thao tác IndexedDB.'));
          };
        } catch (err) {
          reject(err);
          return;
        }

        tx.oncomplete = () => {
          db.close();
          resolve(hasResult ? resultValue : (undefined as T));
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error('Transaction IndexedDB thất bại.'));
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error ?? new Error('Transaction IndexedDB bị hủy.'));
        };
      })
  );
}

export class IndexedDbProjectStorage implements ProjectStorageAdapter {
  async listProjects(): Promise<VideoProject[]> {
    const items = await runTx<VideoProject[]>(STORE_PROJECTS, 'readonly', (tx) =>
      tx.objectStore(STORE_PROJECTS).getAll()
    );
    return (items ?? []).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  async getProject(id: string): Promise<VideoProject | null> {
    const item = await runTx<VideoProject | undefined>(STORE_PROJECTS, 'readonly', (tx) =>
      tx.objectStore(STORE_PROJECTS).get(id)
    );
    return item ?? null;
  }

  async saveProject(project: VideoProject): Promise<void> {
    await runTx(STORE_PROJECTS, 'readwrite', (tx) =>
      tx.objectStore(STORE_PROJECTS).put(project)
    );
  }

  async renameProject(id: string, newName: string): Promise<VideoProject> {
    const existing = await this.getProject(id);
    if (!existing) {
      throw new Error('Không tìm thấy dự án để đổi tên.');
    }
    const updated: VideoProject = {
      ...existing,
      name: newName.trim(),
      updatedAt: new Date().toISOString(),
    };
    await this.saveProject(updated);
    return updated;
  }

  async deleteProject(id: string): Promise<void> {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_PROJECTS, STORE_VIDEO_BLOBS, STORE_META], 'readwrite');
      tx.objectStore(STORE_PROJECTS).delete(id);
      tx.objectStore(STORE_VIDEO_BLOBS).delete(id);

      const metaStore = tx.objectStore(STORE_META);
      const activeReq = metaStore.get(ACTIVE_PROJECT_KEY);
      activeReq.onsuccess = () => {
        const row = activeReq.result as { key: string; value: string | null } | undefined;
        if (row?.value === id) {
          metaStore.put({ key: ACTIVE_PROJECT_KEY, value: null });
        }
      };

      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('Không thể xóa dự án khỏi IndexedDB.'));
      };
    });
  }

  async saveProjectVideoBlob(
    projectId: string,
    blob: Blob
  ): Promise<{ ok: boolean; errorMessage?: string }> {
    try {
      await runTx(STORE_VIDEO_BLOBS, 'readwrite', (tx) =>
        tx.objectStore(STORE_VIDEO_BLOBS).put({
          projectId,
          blob,
          savedAt: new Date().toISOString(),
        })
      );
      return { ok: true };
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'QuotaExceededError'
          ? 'Video vượt quá dung lượng lưu trữ trình duyệt (IndexedDB Quota). Metadata dự án vẫn được lưu, nhưng video cần chọn lại sau khi tải lại trang.'
          : 'Không thể lưu dữ liệu video vào IndexedDB trên trình duyệt này.';
      return { ok: false, errorMessage: msg };
    }
  }

  async getProjectVideoBlob(projectId: string): Promise<Blob | null> {
    const record = await runTx<{ projectId: string; blob: Blob } | undefined>(
      STORE_VIDEO_BLOBS,
      'readonly',
      (tx) => tx.objectStore(STORE_VIDEO_BLOBS).get(projectId)
    );
    return record?.blob ?? null;
  }

  async getActiveProjectId(): Promise<string | null> {
    const record = await runTx<{ key: string; value: string | null } | undefined>(
      STORE_META,
      'readonly',
      (tx) => tx.objectStore(STORE_META).get(ACTIVE_PROJECT_KEY)
    );
    return record?.value ?? null;
  }

  async setActiveProjectId(id: string | null): Promise<void> {
    await runTx(STORE_META, 'readwrite', (tx) =>
      tx.objectStore(STORE_META).put({ key: ACTIVE_PROJECT_KEY, value: id })
    );
  }

  async getSettings(): Promise<AppSettings | null> {
    const record = await runTx<{ key: string; value: AppSettings } | undefined>(
      STORE_META,
      'readonly',
      (tx) => tx.objectStore(STORE_META).get(SETTINGS_KEY)
    );
    return record?.value ?? null;
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    await runTx(STORE_META, 'readwrite', (tx) =>
      tx.objectStore(STORE_META).put({ key: SETTINGS_KEY, value: settings })
    );
  }
}

export const projectStorage: ProjectStorageAdapter = new IndexedDbProjectStorage();
