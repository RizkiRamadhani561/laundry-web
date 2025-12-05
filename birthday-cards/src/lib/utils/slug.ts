import slugify from 'slugify';
import { v4 as uuidv4 } from 'uuid';

export function generateSlug(name: string): string {
  const baseSlug = slugify(name, {
    lower: true,
    strict: true,
    trim: true,
  });

  // Add random suffix to ensure uniqueness
  const randomSuffix = uuidv4().substring(0, 8);
  return `${baseSlug}-${randomSuffix}`;
}