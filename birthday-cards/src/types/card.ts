export interface Card {
  id: string;
  slug: string;
  name: string;
  age?: number;
  message: string;
  createdAt: string;
}

export interface CreateCardInput {
  name: string;
  age?: number;
  message: string;
}