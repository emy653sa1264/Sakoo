import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileDrop } from './FileDrop';
import { ApiError } from '@/lib/api';

const upload = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', async (orig) => ({ ...(await orig<typeof import('@/lib/api')>()), uploadFile: upload }));

afterEach(() => upload.mockReset());

describe('FileDrop', () => {
  it('uploads a picked file and shows a preview row with persian size', async () => {
    upload.mockImplementation(async (_k: string, f: File, onProgress?: (n: number) => void) => {
      onProgress?.(100);
      return { id: 'f1', mime: f.type, size: f.size, originalName: f.name };
    });
    const onUploaded = vi.fn();
    render(
      <FileDrop kind="photo" accept="image/jpeg" title="بارگذاری عکس" hint="JPG، حداکثر ۵ مگابایت" onUploaded={onUploaded} />,
    );
    const file = new File([new Uint8Array(1024 * 300)], 'photo-3x4.jpg', { type: 'image/jpeg' });
    await userEvent.upload(screen.getByLabelText('بارگذاری عکس'), file);
    await waitFor(() => expect(onUploaded).toHaveBeenCalledWith(expect.objectContaining({ id: 'f1' })));
    expect(upload).toHaveBeenCalledWith('photo', file, expect.any(Function));
    expect(screen.getByText('photo-3x4.jpg')).toBeInTheDocument();
    expect(screen.getByText('۳۰۰ کیلوبایت')).toBeInTheDocument();
  });

  it('shows the server error message', async () => {
    upload.mockRejectedValue(new ApiError(413, 'FILE_TOO_LARGE', 'حجم فایل بیش از حد مجاز است.'));
    render(<FileDrop kind="document" title="بارگذاری مدرک" onUploaded={() => {}} />);
    await userEvent.upload(screen.getByLabelText('بارگذاری مدرک'), new File(['x'], 'a.pdf', { type: 'application/pdf' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('حجم فایل بیش از حد مجاز است.');
  });
});
