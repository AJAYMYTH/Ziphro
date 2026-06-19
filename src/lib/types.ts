export type Priority = 'high' | 'medium' | 'low';
export type TaskStatus = 'pending' | 'in_progress' | 'completed';

export interface Task {
  id: string;
  description: string;
  priority: Priority;
  status: TaskStatus;
  tags: string[];
  due_date?: string;
  created_at: string;
  updated_at: string;
  completed_at?: string;
  completion_note?: string;
  notes?: string;
  device_id: string;
  vector_clock: Record<string, number>;
}
