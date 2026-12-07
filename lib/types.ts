export type Area = "work" | "personal";
export type Priority = 1 | 2 | 3;

export interface Project {
  id: string;
  name: string;
  area: Area;
  parent_id: string | null;
  notes: string;
  archived: boolean;
  created_at: string;
}

export interface Task {
  id: string;
  project_id: string | null;
  parent_task_id: string | null;
  area: Area | null;
  title: string;
  notes: string;
  priority: Priority;
  due_date: string | null;
  done: boolean;
  done_at: string | null;
  created_at: string;
  updated_at: string;
  comments?: { count: number }[];
}

export interface Comment {
  id: string;
  task_id: string;
  body: string;
  source: "app" | "claude";
  created_at: string;
}

export const AREA_LABEL: Record<Area, string> = {
  work: "Laboral",
  personal: "Personal",
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  1: "Alta",
  2: "Media",
  3: "Baja",
};
