export interface StarterLessonSpec {
  title: string;
  context: string;
  problem: string;
  mistake: string;
  conceptExplanation: string;
  rootCause: string;
  fixSummary: string;
  howToSpot: string;
  relatedPitfalls: string;
  takeaway: string;
  mistakePattern: string;
  whenNotApplicable: string;
  concepts: string[];
  badCodeExample: string;
  goodCodeExample: string;
  codeExplanation: string;
  reviewQuestions: Array<{ question: string; expectedAnswer: string }>;
}
