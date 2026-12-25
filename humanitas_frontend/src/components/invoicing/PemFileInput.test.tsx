import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PemFileInput, pemFileProblem } from './PemFileInput';

const CERT = '-----BEGIN CERTIFICATE-----\r\nMIIB\r\n-----END CERTIFICATE-----\r\n';
const KEY = '-----BEGIN PRIVATE KEY-----\nMIIE\n-----END PRIVATE KEY-----\n';
const file = (text: string, name: string) => new File([text], name, { type: 'application/x-pem-file' });

describe('certificate and key files', () => {
  it('knows a certificate from a key and a request', () => {
    expect(pemFileProblem('certificate', CERT)).toBeNull();
    expect(pemFileProblem('certificate', KEY)).toMatch(/contains a private key/);
    expect(pemFileProblem('certificate', 'hello')).toMatch(/No certificate/);
    expect(pemFileProblem('private-key', KEY)).toBeNull();
    expect(pemFileProblem('private-key', '-----BEGIN RSA PRIVATE KEY-----\nx\n-----END RSA PRIVATE KEY-----')).toBeNull();
    expect(pemFileProblem('private-key', '-----BEGIN CERTIFICATE REQUEST-----\nx')).toMatch(/request \(CSR\)/);
    expect(pemFileProblem('private-key', CERT)).toMatch(/No private key/);
  });

  it('reads the chosen .pem into the field with Unix line ends, and refuses the wrong file', async () => {
    const onText = vi.fn();
    render(<PemFileInput kind="certificate" onText={onText} />);
    const input = screen.getByTestId('pem-file-certificate');
    fireEvent.change(input, { target: { files: [file(KEY, 'company.key')] } });
    await new Promise((r) => setTimeout(r, 20));
    expect(onText).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { files: [file(CERT, '0012345678-SYS.pem')] } });
    await waitFor(() => expect(onText).toHaveBeenCalledWith('-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n', '0012345678-SYS.pem'));
    expect(screen.getByText('0012345678-SYS.pem')).toBeTruthy();
  });

  it('reads a .key file for the private key', async () => {
    const onText = vi.fn();
    render(<PemFileInput kind="private-key" onText={onText} />);
    fireEvent.change(screen.getByTestId('pem-file-private-key'), { target: { files: [file(KEY, 'einvoice.key')] } });
    await waitFor(() => expect(onText).toHaveBeenCalledWith(KEY, 'einvoice.key'));
    expect(screen.getByRole('button', { name: /Upload private key file/ })).toBeTruthy();
  });
});
