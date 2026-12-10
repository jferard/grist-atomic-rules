import fs from 'node:fs';
import {expect} from "earl";
import Papa from 'papaparse';
import {LitteralTranslator, Node, NodeCleaner, RawNodeFactory} from "../src/grist-atomic-rules";

export function assertDefined<T>(value: T): asserts value is NonNullable<T> {
    expect(value).not.toEqual(undefined as T);
}

export function assertNonNull<T>(value: T): asserts value is NonNullable<T> {
    expect(value).not.toEqual(null as T);
}

export function loadCSV(csvPath: fs.PathOrFileDescriptor): Record<string, string>[] {
    /// *******************************
    /// HEADER : False => Grist tables
    /// *******************************
    const fileContent = fs.readFileSync(csvPath, 'utf-8');

    const result = Papa.parse(fileContent, {
        header: true,        // Converts rows into objects using the first row as keys
        skipEmptyLines: true // Ignores trailing newlines
    });

    return result.data as Record<string, string>[];
}