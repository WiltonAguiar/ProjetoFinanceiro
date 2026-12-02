import React from 'react';

interface PaperCardProps {
  children: React.ReactNode;
  className?: string;
  as?: 'section' | 'article' | 'div';
}

export function PaperCard({
  children,
  className = '',
  as: Tag = 'article',
}: PaperCardProps) {
  return (
    <Tag
      className={`bg-white border-2 border-cocoa rounded-[20px] p-4 sm:p-5 shadow-card ${className}`}
    >
      {children}
    </Tag>
  );
}
