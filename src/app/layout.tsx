import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Crystal Report Sender - Automatisation d'envoi PDF par Email",
  description:
    "Application desktop pour automatiser l'envoi d'états Crystal Report sous format PDF par email avec gestion des paramètres et historique des envois.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
