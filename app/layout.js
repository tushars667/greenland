import './styles.css';

export const metadata = {
  title: 'Hotel Greenland Udaipur | Book Direct',
  description: 'Book an overnight stay directly with Hotel Greenland Udaipur.'
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
