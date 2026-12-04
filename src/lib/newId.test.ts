import { randomUUID } from 'expo-crypto';
import { newId } from '@/lib/newId';

jest.mock('expo-crypto', () => ({ randomUUID: jest.fn() }));

test('el id sale del generador criptográfico de expo-crypto', () => {
  jest.mocked(randomUUID).mockReturnValue('6f1c2e0a-8a9b-4c3d-9e8f-0a1b2c3d4e5f');
  expect(newId()).toBe('6f1c2e0a-8a9b-4c3d-9e8f-0a1b2c3d4e5f');
  expect(randomUUID).toHaveBeenCalledTimes(1);
});
