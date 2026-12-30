export interface Annual {
  year: number;
  total: number;
  days: number[];
  hours: number[];
  active: number;
  streak: number;
  peak: number;
  month: number;
  late: number;
  start: number;
  first: string;
  last: string;
  through: string;
  sources: { name: string; count: number }[];
  identity: string;
  quote: string[];
}
