import { db } from "./db";
import type { Classroom } from "@/types/entities";
import { triggerAutoSync } from "@/hooks/useAutoSync";

export const classroomRepo = {
  async getAll(): Promise<Classroom[]> {
    return db.classrooms.filter((c) => c.statusAktif === true).toArray();
  },

  async save(classroom: Classroom): Promise<number> {
    const result = await db.classrooms.put(classroom);
    triggerAutoSync();
    return result;
  },

  async delete(id: number): Promise<void> {
    if (!id || typeof id !== 'number') {
      console.warn('delete: invalid id', { id });
      return;
    }
    await db.classrooms.delete(id);
    triggerAutoSync();
  },

  async softDelete(id: number): Promise<void> {
    if (!id || typeof id !== 'number') {
      console.warn('softDelete: invalid id', { id });
      return;
    }
    await db.classrooms.update(id, { statusAktif: false, diubahPada: Date.now() });
    triggerAutoSync();
  },
};
