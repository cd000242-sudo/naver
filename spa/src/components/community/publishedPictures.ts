import { createContext } from 'react';

/** `{ <picture id>: address }` of the pictures published as files with the page; empty inside the community itself. */
export const PublishedPictures = createContext<Record<string, string>>({});
