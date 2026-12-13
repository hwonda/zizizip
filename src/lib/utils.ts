import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** shadcn 컴포넌트용 클래스 병합. 뒤에 온 Tailwind 클래스가 앞의 것을 덮는다. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
