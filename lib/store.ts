"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";
import type { Area, Comment, Project, Task } from "./types";

const TASK_COLS =
  "id,project_id,parent_task_id,area,title,notes,priority,due_date,done,done_at,created_at,updated_at,comments(count)";

export type NewTask = Partial<Omit<Task, "id" | "created_at" | "updated_at" | "comments">> & {
  title: string;
};

export function useStore() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const sb = supabase();
    const [p, t] = await Promise.all([
      sb.from("projects").select("*").order("created_at"),
      sb.from("tasks").select(TASK_COLS).order("created_at"),
    ]);
    if (p.error || t.error) {
      setError((p.error ?? t.error)!.message);
    } else {
      setProjects(p.data as Project[]);
      setTasks(t.data as Task[]);
      setError(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    reload();
    // Al volver a la pestaña, traer lo que se haya cargado desde Claude u otro dispositivo.
    const onVis = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onVis);
    };
  }, [reload]);

  const fail = useCallback(
    (msg: string) => {
      setError(msg);
      reload();
    },
    [reload]
  );

  // ── Proyectos ──
  const addProject = useCallback(
    async (name: string, area: Area, parent_id: string | null = null) => {
      const { data, error } = await supabase()
        .from("projects")
        .insert({ name, area, parent_id })
        .select()
        .single();
      if (error) return fail(error.message);
      setProjects((ps) => [...ps, data as Project]);
      return data as Project;
    },
    [fail]
  );

  const updateProject = useCallback(
    async (id: string, patch: Partial<Project>) => {
      setProjects((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));
      // Un componente hereda el área de su proyecto padre.
      if (patch.area) {
        setProjects((ps) => ps.map((p) => (p.parent_id === id ? { ...p, area: patch.area! } : p)));
        await supabase().from("projects").update({ area: patch.area }).eq("parent_id", id);
      }
      const { error } = await supabase().from("projects").update(patch).eq("id", id);
      if (error) fail(error.message);
    },
    [fail]
  );

  const deleteProject = useCallback(
    async (id: string) => {
      const { error } = await supabase().from("projects").delete().eq("id", id);
      if (error) return fail(error.message);
      reload();
    },
    [fail, reload]
  );

  // ── Pendientes ──
  const addTask = useCallback(
    async (t: NewTask) => {
      const { data, error } = await supabase().from("tasks").insert(t).select(TASK_COLS).single();
      if (error) return fail(error.message);
      setTasks((ts) => [...ts, data as unknown as Task]);
      return data as unknown as Task;
    },
    [fail]
  );

  const updateTask = useCallback(
    async (id: string, patch: Partial<Task>) => {
      setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)));
      const { error } = await supabase().from("tasks").update(patch).eq("id", id);
      if (error) fail(error.message);
    },
    [fail]
  );

  const deleteTask = useCallback(
    async (id: string) => {
      setTasks((ts) => ts.filter((t) => t.id !== id && t.parent_task_id !== id));
      const { error } = await supabase().from("tasks").delete().eq("id", id);
      if (error) fail(error.message);
    },
    [fail]
  );

  // ── Comentarios ──
  const loadComments = useCallback(async (taskId: string) => {
    const { data, error } = await supabase()
      .from("comments")
      .select("*")
      .eq("task_id", taskId)
      .order("created_at");
    if (error) {
      setError(error.message);
      return [] as Comment[];
    }
    return data as Comment[];
  }, []);

  const addComment = useCallback(
    async (taskId: string, body: string) => {
      const { data, error } = await supabase()
        .from("comments")
        .insert({ task_id: taskId, body })
        .select()
        .single();
      if (error) {
        fail(error.message);
        return null;
      }
      setTasks((ts) =>
        ts.map((t) =>
          t.id === taskId ? { ...t, comments: [{ count: (t.comments?.[0]?.count ?? 0) + 1 }] } : t
        )
      );
      return data as Comment;
    },
    [fail]
  );

  const deleteComment = useCallback(
    async (taskId: string, commentId: string) => {
      const { error } = await supabase().from("comments").delete().eq("id", commentId);
      if (error) return fail(error.message);
      setTasks((ts) =>
        ts.map((t) =>
          t.id === taskId
            ? { ...t, comments: [{ count: Math.max(0, (t.comments?.[0]?.count ?? 1) - 1) }] }
            : t
        )
      );
    },
    [fail]
  );

  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const areaOf = useCallback(
    (t: Task): Area | null => (t.project_id ? projectById.get(t.project_id)?.area ?? t.area : t.area),
    [projectById]
  );

  return {
    projects,
    tasks,
    loading,
    error,
    setError,
    reload,
    projectById,
    areaOf,
    addProject,
    updateProject,
    deleteProject,
    addTask,
    updateTask,
    deleteTask,
    loadComments,
    addComment,
    deleteComment,
  };
}

export type Store = ReturnType<typeof useStore>;
