import { http } from "./client";
import type {
  ActionType,
  ActivityLog,
  AnalyticsReport,
  AnalyticsScopeType,
  AppNotification,
  Board,
  CalendarItem,
  Changes,
  TaskAction,
  TaskActionInput,
  OpenType,
  AccessSettings,
  Comment,
  Entity,
  Label,
  AppRelease,
  ApiKey,
  ApiAbility,
  Meta,
  ObserverRequest,
  Paginated,
  Project,
  Status,
  StatusCategory,
  Task,
  TaskInput,
  User,
  Attachment,
} from "@/types/models";

/**
 * Unwraps the Odoo `{ data: … }` resource envelope on single-resource and
 * non-paginated collection responses, while leaving paginated bodies
 * (`{ data, links, meta }`) and bare bodies (`{ token, user }`, `{ count }`,
 * `/meta`, …) untouched — those callers read the wrapper or the body as-is.
 */
const unwrap = (body: unknown): unknown =>
  body !== null && typeof body === "object" && "data" in body && !("meta" in body) && !("links" in body)
    ? (body as { data: unknown }).data
    : body;

const data = <T>(promise: Promise<{ data: T }>) => promise.then((response) => unwrap(response.data) as T);

/** Optional per-call settings; `signal` lets a view abort the request (see useRequest). */
export interface CallOptions {
  signal?: AbortSignal;
}

export type TaskQuery = Partial<{
  board_id: number;
  project_id: number;
  status_id: number;
  category: StatusCategory[];
  assignee_id: number | "me";
  priority: string[];
  label_id: number;
  search: string;
  overdue: boolean;
  open: boolean;
  dated: boolean;
  from: string;
  to: string;
  sort: "position" | "due_at" | "priority" | "created_at" | "updated_at";
  /** Tasks shared with me read-only (observer), outside my usual reach. */
  observed: boolean;
  /** Only the archived tasks (hidden everywhere else). */
  archived: boolean;
}>;

/** Hidden-captcha proof sent with the sign-in (see services/captcha). */
export interface CaptchaProof {
  captcha_token?: string;
  captcha_nonce?: string;
  website?: string;
}

export const authApi = {
  challenge: (o: CallOptions = {}) => data(http.get<{ token: string | null; salt: string | null; difficulty: number }>("/auth/challenge", o)),
  login: (email: string, password: string, proof: CaptchaProof = {}, device_name = "web") =>
    data(http.post<{ token: string; user: User }>("/auth/login", { email, password, device_name, ...proof })),
  me: () => data(http.get<User>("/auth/me")),
  logout: () => http.post("/auth/logout"),
  updateProfile: (payload: FormData | Record<string, unknown>) => data(http.post<User>("/profile", payload)),
};

export const uploadsApi = {
  /** Uploads an editor image and returns its public URL. */
  image: (file: File | Blob, onProgress?: (percent: number) => void) => {
    const body = new FormData();
    body.append("image", file);
    return data(
      http.post<{ url: string }>("/uploads/images", body, {
        timeout: 120_000,
        onUploadProgress: (event) => event.total && onProgress?.((event.loaded / event.total) * 100),
      }),
    );
  },
};

/** Raw `/meta` shape from the Odoo backend; field names differ from `Meta`. */
interface MetaResponse {
  colors: Meta["colors"];
  icons: Meta["table_icons"];
  priorities: Meta["priorities"];
  categories: Meta["status_categories"];
  roles: Meta["roles"];
  topics: Meta["notification_topics"];
  locales: Meta["locales"];
  deadline_hours: Meta["deadline_warning_hours"];
  access: Meta["access"];
  upload?: Meta["uploads"];
}

/** True only when the server's upload block carries the `images`/`files` rule shape. */
function isUploadRules(u: Meta["uploads"]): u is NonNullable<Meta["uploads"]> {
  return !!u && Array.isArray(u.images?.extensions) && Array.isArray(u.files?.extensions);
}

export const metaApi = {
  /** Reference lists; maps the Odoo field names onto our `Meta` shape. */
  get: async (o: CallOptions = {}): Promise<Meta> => {
    const m = await data<MetaResponse>(http.get<MetaResponse>("/meta", o));
    return {
      colors: m.colors,
      table_icons: m.icons,
      priorities: m.priorities,
      status_categories: m.categories,
      roles: m.roles,
      notification_topics: m.topics,
      locales: m.locales,
      deadline_warning_hours: m.deadline_hours,
      access: m.access,
      // Only pass the server rules through when well-formed; otherwise the
      // upload composable falls back to DEFAULT_UPLOAD_RULES instead of crashing.
      uploads: isUploadRules(m.upload) ? m.upload : undefined,
    };
  },
};

export const usersApi = {
  list: (params: { search?: string; role?: string; page?: number; entity_id?: number } = {}, o: CallOptions = {}) => data(http.get<Paginated<User>>("/users", { params, ...o })),
  directory: (params: { search?: string; task_id?: number; everyone?: boolean } = {}, o: CallOptions = {}) => data(http.get<User[]>("/users/directory", { params, ...o })),
  create: (payload: Partial<User> & { password: string; password_confirmation: string }) => data(http.post<User>("/users", payload)),
  update: (id: number, payload: Partial<User> & { password?: string; password_confirmation?: string }) => data(http.patch<User>(`/users/${id}`, payload)),
  remove: (id: number) => http.delete(`/users/${id}`),
  /** What saving these entities would take from the person (projects, tables, tasks of the entities left). */
  entityImpact: (id: number, entityIds: number[], o: CallOptions = {}) =>
    data(
      http.get<{ entities: string[]; projects: { id: number; name: string }[]; boards: number; tasks: number; kept: number }>(`/users/${id}/entity-impact`, {
        params: { entity_ids: entityIds },
        ...o,
      }),
    ),
};

export const settingsApi = {
  access: () => data(http.get<AccessSettings>("/settings/access")),
  updateAccess: (payload: Partial<AccessSettings>) => data(http.put<AccessSettings>("/settings/access", payload)),
};

export const entitiesApi = {
  list: (o: CallOptions = {}) => data(http.get<Entity[]>("/entities", o)),
  create: (payload: Partial<Entity>) => data(http.post<Entity>("/entities", payload)),
  update: (id: number, payload: Partial<Entity>) => data(http.patch<Entity>(`/entities/${id}`, payload)),
  remove: (id: number) => http.delete(`/entities/${id}`),
};

export const projectsApi = {
  list: (archived = false, o: CallOptions = {}) => data(http.get<Project[]>("/projects", { params: { archived: archived ? 1 : 0 }, ...o })),
  get: (id: number, o: CallOptions = {}, archived = false) =>
    data(http.get<Project>(`/projects/${id}`, { params: archived ? { archived: 1 } : {}, ...o })),
  create: (payload: Partial<Project> & { manager_ids?: number[] }) => data(http.post<Project>("/projects", payload)),
  update: (id: number, payload: Partial<Project> & { manager_ids?: number[]; archived?: boolean }) =>
    data(http.patch<Project>(`/projects/${id}`, payload)),
  remove: (id: number) => http.delete(`/projects/${id}`),
};

export const boardsApi = {
  get: (id: number, o: CallOptions = {}) => data(http.get<Board>(`/boards/${id}`, o)),
  create: (projectId: number, payload: Partial<Board>) => data(http.post<Board>(`/projects/${projectId}/boards`, payload)),
  update: (id: number, payload: Partial<Board> & { archived?: boolean }) => data(http.patch<Board>(`/boards/${id}`, payload)),
  remove: (id: number) => http.delete(`/boards/${id}`),
  addStatus: (boardId: number, payload: { name: string; color?: string }) =>
    data(http.post<Status>(`/boards/${boardId}/statuses`, payload)),
  updateStatus: (id: number, payload: Partial<Pick<Status, "name" | "category" | "color">>) =>
    data(http.patch<Status>(`/statuses/${id}`, payload)),
  reorderStatuses: (boardId: number, ids: number[]) => data(http.put<Status[]>(`/boards/${boardId}/statuses/order`, { ids })),
  removeStatus: (id: number, moveTo?: number) => http.delete(`/statuses/${id}`, { params: { move_to: moveTo } }),
  /** Move a table to another project. */
  transfer: (id: number, projectId: number) => data(http.post<Board>(`/boards/${id}/transfer`, { project_id: projectId })),
  /** Duplicate a table into a project, optionally with its tasks. */
  copy: (id: number, payload: { project_id: number; name?: string; tasks?: boolean; dates?: boolean; assignees?: boolean; observers?: boolean }) =>
    data(http.post<Board>(`/boards/${id}/copy`, payload)),
  activity: (id: number, params: ActivityQuery = {}, o: CallOptions = {}) => data(http.get<Paginated<ActivityLog>>(`/boards/${id}/activity`, { params, ...o })),
};

export const tasksApi = {
  list: (params: TaskQuery, o: CallOptions = {}) => data(http.get<Task[]>("/tasks", { params, ...o })),
  /** Count of my open tasks (assigned + shared), for the nav badge. */
  mineCount: (o: CallOptions = {}) => data(http.get<{ count: number }>("/tasks/mine/count", o)),
  get: (id: number, o: CallOptions = {}) => data(http.get<Task>(`/tasks/${id}`, o)),
  create: (boardId: number, payload: TaskInput) => data(http.post<Task>(`/boards/${boardId}/tasks`, payload)),
  update: (id: number, payload: Partial<TaskInput> & { archived?: boolean }) => data(http.patch<Task>(`/tasks/${id}`, payload)),
  /** Live progress save that never locks the task sheet (background write). */
  setProgress: (id: number, progress: number | null) => data(http.patch<Task>(`/tasks/${id}`, { progress }, { ptBackground: true } as never)),
  move: (id: number, statusId: number, position?: number) =>
    data(http.post<Task>(`/tasks/${id}/move`, { status_id: statusId, position })),
  /** Move a task to another table. */
  transfer: (id: number, boardId: number) => data(http.post<Task>(`/tasks/${id}/transfer`, { board_id: boardId })),
  /** Duplicate a task into a table, with optional dates/labels/assignees/observers. */
  copy: (id: number, payload: { board_id: number; title?: string; dates?: boolean; labels?: boolean; assignees?: boolean; observers?: boolean }) =>
    data(http.post<Task>(`/tasks/${id}/copy`, payload)),
  /** Move several tasks to one table. */
  bulkTransfer: (taskIds: number[], boardId: number) => data(http.post<{ count: number }>("/tasks/bulk/transfer", { task_ids: taskIds, board_id: boardId })),
  /** Copy several tasks into one table (each title gets the prefix). */
  bulkCopy: (taskIds: number[], payload: { board_id: number; prefix?: string; dates?: boolean; labels?: boolean; assignees?: boolean; observers?: boolean }) =>
    data(http.post<{ count: number }>("/tasks/bulk/copy", { task_ids: taskIds, ...payload })),
  remove: (id: number) => http.delete(`/tasks/${id}`),
  activity: (id: number, params: ActivityQuery = {}, o: CallOptions = {}) => data(http.get<Paginated<ActivityLog>>(`/tasks/${id}/activity`, { params, ...o })),
  /** Who may read this task (read-only), whatever their other access. */
  setObservers: (id: number, userIds: number[]) => data(http.put<User[]>(`/tasks/${id}/observers`, { user_ids: userIds })),
};

export const commentsApi = {
  list: (taskId: number, o: CallOptions = {}) => data(http.get<Comment[]>(`/tasks/${taskId}/comments`, o)),
  create: (taskId: number, body: string, mention_ids: number[], attachment_ids: string[] = []) =>
    data(http.post<Comment>(`/tasks/${taskId}/comments`, { body, mention_ids, attachment_ids })),
  update: (id: number, body: string, mention_ids: number[], attachment_ids?: string[]) =>
    data(http.patch<Comment>(`/comments/${id}`, { body, mention_ids, attachment_ids })),
  remove: (id: number) => http.delete(`/comments/${id}`),
};

/**
 * Scheduled "actions" on a task — Odoo `mail.activity` records. A task's
 * assignees create their own reminders (call, e-mail, to-do…) with a due
 * date; the owner is reminded on the day. Distinct from the audit trail
 * exposed by `tasksApi.activity`.
 */
export const actionTypesApi = {
  list: (o: CallOptions = {}) => data(http.get<ActionType[]>("/activity-types", o)),
};

export const actionsApi = {
  list: (taskId: number, o: CallOptions = {}) => data(http.get<TaskAction[]>(`/tasks/${taskId}/activities`, o)),
  create: (taskId: number, payload: TaskActionInput) => data(http.post<TaskAction>(`/tasks/${taskId}/activities`, payload)),
  update: (id: number, payload: TaskActionInput) => data(http.patch<TaskAction>(`/activities/${id}`, payload)),
  /** Cancel (delete) an action. */
  remove: (id: number) => http.delete(`/activities/${id}`),
  /** Mark done — Odoo logs a "done" message with the optional feedback. */
  done: (id: number, feedback?: string) => http.post(`/activities/${id}/done`, feedback ? { feedback } : {}),
  /** My activities across every Odoo app (tasks, sales, purchases…), paginated. */
  mine: (params: ActivitiesMineQuery = {}, o: CallOptions = {}) => data(http.get<Paginated<TaskAction>>("/activities/mine", { params, ...o })),
  /** Counts for the state tabs. */
  mineCount: (o: CallOptions = {}) => data(http.get<ActivityCounts>("/activities/mine/count", o)),
};

export type ActivitiesMineQuery = Partial<{ state: "overdue" | "today" | "planned"; scope: string; res_model: string; page: number; per_page: number }>;
export interface ActivityCounts {
  overdue: number;
  today: number;
  planned: number;
  total: number;
  by_model?: { res_model: string; res_model_name?: string; count: number }[];
}

export type CalendarQuery = TaskQuery & { from: string; to: string; tasks?: 0 | 1; activities?: 0 | 1 };

/**
 * Tasks and scheduled activities for a date range, in one list. The response is
 * `{ data, meta }`, so read `data` directly rather than through the envelope
 * helper. Accepts the same filters as `/tasks`.
 */
export const calendarApi = {
  list: (params: CalendarQuery, o: CallOptions = {}): Promise<CalendarItem[]> =>
    http.get<{ data: CalendarItem[] }>("/calendar", { params, ...o }).then((response) => response.data?.data ?? []),
};

export const attachmentsApi = {
  /** Uploads one comment file; it stays pending until a comment claims it. No timeout: big files on slow links. */
  upload: (taskId: number, file: File, onProgress?: (percent: number) => void, signal?: AbortSignal) => {
    const body = new FormData();
    body.append("file", file);
    return data(
      http.post<Attachment>(`/tasks/${taskId}/attachments`, body, {
        timeout: 0,
        signal,
        onUploadProgress: (event) => event.total && onProgress?.((event.loaded / event.total) * 100),
      }),
    );
  },
  remove: (id: string) => http.delete(`/attachments/${id}`),
};

export const labelsApi = {
  list: () => data(http.get<Label[]>("/labels")),
  create: (payload: Pick<Label, "name" | "color">) => data(http.post<Label>("/labels", payload)),
  update: (id: number, payload: Partial<Pick<Label, "name" | "color">>) => data(http.patch<Label>(`/labels/${id}`, payload)),
  remove: (id: number) => http.delete(`/labels/${id}`),
};

export type ActivityQuery = Partial<{
  event: string[];
  user_id: number;
  project_id: number;
  subject_type: string;
  from: string;
  to: string;
  cursor: string;
  per_page: number;
}>;

export const activityApi = {
  list: (params: ActivityQuery = {}, o: CallOptions = {}) => data(http.get<Paginated<ActivityLog>>("/activity", { params, ...o })),
};

/** Managers' and viewers' home: what needs a decision (GET /dashboard). */
/** The four decision tiles of the managers' home. */
export type DashboardBucket = "overdue" | "due_soon" | "unassigned" | "stalled";

export interface DashboardOverview {
  counts: { overdue: number; due_soon: number; unassigned: number; stalled: number; open: number; done_today: number };
  lists: Record<DashboardBucket, Task[]>;
  projects: {
    id: number;
    name: string;
    color: string | null;
    icon: string | null;
    ends_on: string | null;
    days_left: number | null;
    total: number;
    done: number;
    overdue: number;
    progress: number;
    risk: "late" | "overdue" | "tight";
  }[];
  team: { user: Pick<User, "id" | "name" | "avatar_url">; open: number; overdue: number; due_soon: number }[];
  thresholds: { stall_days: number; soon_hours: number };
  health: { on_track: number; done_week: number };
  trend: { date: string; created: number; completed: number }[];
}

export const dashboardApi = {
  overview: (o: CallOptions = {}) => data(http.get<DashboardOverview>("/dashboard", o)),
  /** One tile's tasks in full, 20 per page. */
  bucket: (bucket: DashboardBucket, page = 1, o: CallOptions = {}) =>
    data(http.get<Paginated<Task>>(`/dashboard/${bucket}`, { params: { page }, ...o })),
};

export const analyticsApi = {
  report: (params: { scope: AnalyticsScopeType; id?: number | null; from?: string; to?: string; entity_id?: number | null }, o: CallOptions = {}) =>
    data(http.get<AnalyticsReport>("/analytics", { params, ...o })),
};

export const appApi = {
  /** Current build info + a fresh signed download link, for signed-in people. */
  latest: async (platform: "android" = "android", o: CallOptions = {}) => {
    // Some backends omit the `available` flag and just return the release; treat a
    // release that has a download link as available.
    const res = await data(http.get<AppRelease>("/app/releases/latest", { params: { platform }, ...o }));
    return { ...res, available: res.available ?? Boolean(res.download_url) };
  },
};

export const apiKeysApi = {
  list: (o: CallOptions = {}) => data(http.get<ApiKey[]>("/api-keys", o)),
  create: async (payload: { name: string; abilities: ApiAbility[]; expires_at?: string | null }) => {
    // The plaintext is returned once. Laravel named it `token`, Odoo names it `key`; accept either.
    const res = await data(http.post<ApiKey & { key?: string }>("/api-keys", payload));
    return { ...res, token: res.token ?? res.key };
  },
  revoke: (id: number) => http.delete(`/api-keys/${id}`),
};

export const observerRequestsApi = {
  /** The signed-in person's own requests and their outcome. */
  mine: (o: CallOptions = {}) => data(http.get<ObserverRequest[]>("/observer-requests/mine", o)),
  /** Pending requests a decider may act on. */
  pending: (o: CallOptions = {}) => data(http.get<ObserverRequest[]>("/observer-requests", o)),
  create: (payload: { message: string; project_id?: number | null }) => data(http.post<ObserverRequest>("/observer-requests", payload)),
  approve: (id: number, taskIds: number[]) => data(http.post<ObserverRequest>(`/observer-requests/${id}/approve`, { task_ids: taskIds })),
  reject: (id: number, message: string) => data(http.post<ObserverRequest>(`/observer-requests/${id}/reject`, { message })),
};

/** Normalised inbox page: the store reads these fields directly. */
export interface NotificationPage {
  items: AppNotification[];
  unread: number;
  page: number;
  lastPage: number;
}

export const notificationsApi = {
  /**
   * Reads the inbox straight off the HTTP body (not through `data()`), so it
   * tolerates either a `{ data, meta }` envelope or a bare array, and the Odoo
   * `meta.unread_count` field name.
   */
  list: (page = 1, unread = false): Promise<NotificationPage> =>
    http
      .get<{ data?: AppNotification[]; meta?: { unread?: number; unread_count?: number; current_page?: number; last_page?: number } } | AppNotification[]>(
        "/notifications",
        { params: { page, unread: unread ? 1 : 0 } },
      )
      .then((response) => {
        const body = response.data;
        const items = Array.isArray(body) ? body : (body.data ?? []);
        const meta = Array.isArray(body) ? undefined : body.meta;
        return {
          items,
          unread: meta?.unread_count ?? meta?.unread ?? items.filter((n) => !n.read_at).length,
          page: meta?.current_page ?? page,
          lastPage: meta?.last_page ?? 1,
        };
      }),
  read: (id: string) => http.post(`/notifications/${id}/read`),
  readAll: () => http.post("/notifications/read-all"),
  /** Sends the signed-in person a test alert on every channel (inbox, e-mail, push). */
  test: () => data(http.post<{ devices: number; mail: string }>("/notifications/test")),
  registerDevice: (token: string, platform: "web" | "android" | "ios") => http.post("/device-tokens", { token, platform }),
  unregisterDevice: (token: string) => http.delete("/device-tokens", { data: { token } }),
};

/** Parameters shared by `/changes` and the polling form of `/notifications`. */
export interface ChangesQuery {
  /** Server clock from the previous response's `meta.server_time` (not the phone's). */
  last_call_timestamp?: string;
  open_type?: OpenType;
  open_id?: number;
}

export const changesApi = {
  /**
   * Incremental diff for the open screen. Reads the body directly so it tolerates
   * either a `{ data, meta }` envelope (`data` = changes, `meta.server_time`) or a
   * bare `changes` object with `server_time` inside.
   */
  poll: (params: ChangesQuery, o: CallOptions = {}): Promise<{ changes: Changes; serverTime?: string }> =>
    http.get<{ data?: Changes; meta?: { server_time?: string } } | Changes>("/changes", { params, ...o }).then((response) => {
      const body = response.data as { data?: Changes; meta?: { server_time?: string } } & Changes;
      const changes: Changes = body?.data ?? body ?? {};
      const serverTime = body?.meta?.server_time ?? changes.server_time;
      return { changes, serverTime };
    }),
};
