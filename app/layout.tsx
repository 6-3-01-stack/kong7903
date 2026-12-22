import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '체스 아레나 | Chess Arena',
  description:
    'AI 대전과 2인 대전을 지원하는 브라우저 체스 게임. 캐슬링, 앙파상, 프로모션을 포함한 완전한 체스 규칙을 구현했습니다.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
