import { useLayoutEffect } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { DesignSystemPage } from '@/pages/DesignSystemPage';

const router = () =>
  createBrowserRouter([
    { path: '/design', element: <DesignSystemPage /> },
  ]);

export function App() {
  useLayoutEffect(() => {
    document.documentElement.lang = 'fa';
    document.documentElement.dir = 'rtl';
  }, []);
  return <RouterProvider router={router()} />;
}
