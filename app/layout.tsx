import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Git 仓库接入体检',
  description: '输入公开 Git 仓库链接，自动识别文档完整度、跨平台风险与密钥泄露风险，并给出接入就绪度评分。',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
