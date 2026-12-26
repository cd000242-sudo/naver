import { createContext } from 'react';
import type { PublishedPicture } from '../../lib/publicPosts.mjs';

/** `{ <picture id>: file and size }` of the pictures published as files with the post on screen; empty for any other post. */
export const PublishedPictures = createContext<Record<string, PublishedPicture>>({});
