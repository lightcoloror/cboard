import { openDB } from 'idb/with-async-ittr';
import { getArasaacDB } from './arasaacdb';

jest.mock('idb/with-async-ittr', () => ({ openDB: jest.fn() }));

test('opens the symbol cache only on use and closes a connection blocking deletion', async () => {
  expect(openDB).not.toHaveBeenCalled();
  const first = { get: jest.fn().mockResolvedValue(undefined), close: jest.fn() };
  const second = { get: jest.fn().mockResolvedValue(undefined), close: jest.fn() };
  openDB.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  const storage = getArasaacDB();

  await storage.getImageById('fixture');
  expect(openDB).toHaveBeenCalledTimes(1);
  expect(first.get).toHaveBeenCalledWith('images', 'fixture');
  openDB.mock.calls[0][2].blocking();
  await Promise.resolve();
  expect(first.close).toHaveBeenCalledTimes(1);

  await storage.getImageById('another-fixture');
  expect(openDB).toHaveBeenCalledTimes(2);
  expect(second.get).toHaveBeenCalledWith('images', 'another-fixture');
});
