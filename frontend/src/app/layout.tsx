import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Chlorophyll',
  description: 'Chat interface for easy multi-branch idea exploration.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className="bg-bg-base text-text-primary antialiased h-screen overflow-hidden">
        {children}
      </body>
    </html>
  )
}
