/** Задача: строка, у которой есть своё состояние. */
export interface ITask {
  key: string;
  title: string;
}

const TITLES = [
  "Проверить сборку",
  "Ответить в чате",
  "Обновить документацию и выложить её вместе с новой версией",
  "Созвон",
  "Разобрать отзывы, выбрать три важных и завести по ним задачи",
];

export const createTasks = (count: number): ITask[] =>
  Array.from({ length: count }, (_, index) => ({
    key: `t${index}`,
    title: `${index + 1}. ${TITLES[index % TITLES.length]!}`,
  }));

export const taskKey = (task: ITask): string => task.key;

export const areTasksEqual = (before: ITask, after: ITask): boolean =>
  before.key === after.key && before.title === after.title;
