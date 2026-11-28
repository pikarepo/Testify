export type QuizBlueprint = {
  categories: Array<{
    id: string;
    name: string;
    description: string;
    weightPercent: number;
    sortOrder: number;
    questionCount: number;
  }>;
};
