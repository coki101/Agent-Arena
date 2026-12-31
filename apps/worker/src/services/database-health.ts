export interface DatabaseHealth {
  status: 'healthy' | 'unavailable';
  message: string;
}

export const checkDatabase = async (database: D1Database): Promise<DatabaseHealth> => {
  try {
    const result = await database.prepare('SELECT 1 AS ok').first<{ ok: number }>();
    if (result?.ok !== 1) {
      return { status: 'unavailable', message: 'D1 did not return the expected health result.' };
    }
    return { status: 'healthy', message: 'D1 query completed successfully.' };
  } catch {
    return { status: 'unavailable', message: 'D1 did not respond to the health query.' };
  }
};
