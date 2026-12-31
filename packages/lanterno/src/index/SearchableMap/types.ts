/*
 * This file started as a copy of MiniSearch 7.2.0, https://github.com/lucaong/minisearch,
 * tag v7.2.0, commit 3d239d1c3ae7aef1bf5d8945dd7b5f0709f646f5.
 * MIT licence, Copyright 2022 Luca Ongaro. The licence text is in NOTICE at the repository root.
 *
 * It was reformatted with Prettier when it was copied. Later changes are Lanterno's.
 */

export type LeafType = '' & { readonly __tag: unique symbol };

export interface RadixTree<T> extends Map<string, T | RadixTree<T>> {
  // Distinguish between an empty string indicating a leaf node and a non-empty
  // string indicating a subtree. Overriding these types avoids a lot of type
  // assertions elsewhere in the code. It is not 100% foolproof because you can
  // still pass in a blank string '' disguised as `string` and potentially get a
  // leaf value.
  get(key: LeafType): T | undefined;
  get(key: string): RadixTree<T> | undefined;

  set(key: LeafType, value: T): this;
  set(key: string, value: RadixTree<T>): this;
}

export type Entry<T> = [string, T];

export type Path<T> = [RadixTree<T> | undefined, string][];
