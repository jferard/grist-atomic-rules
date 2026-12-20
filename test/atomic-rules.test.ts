/// <reference path="../src/grist.d.ts" />
import {expect} from 'earl';
import {
    exportRules,
    RawACLRule,
    RawResource,
    RowsFactory,
    RulesExporter,
    RulesFactory
} from "../src/grist-atomic-rules";

import path from 'node:path';
import fs from 'node:fs';
import Papa from 'papaparse';
import {loadCSV} from "./tests_helper";

describe("Full test", () => {
    it("Creates a CSV", () => {
        const csvRsPath = path.join(__dirname, 'fixture', '_grist_ACLResources.csv');
        const resRows = loadCSV(csvRsPath);
        const rawResources: RawResource[] = resRows.map((row) => {
            return {id: parseInt(row["id"]), tableId: row["tableId"], colIds: row["colIds"]}
        });

        const csvRlPath = path.join(__dirname, 'fixture', '_grist_ACLRules.csv');
        const rulRows = loadCSV(csvRlPath);
        const rawRules: RawACLRule[] = rulRows.map((row) => {
            const jsonText = row["aclFormulaParsed"];
            let json;
            if (jsonText !== "") {
                json = JSON.parse(jsonText);
            } else {
                json = ""
            }
            return {
                resource: parseInt(row["resource"]),
                aclFormula: row["aclFormula"],
                aclFormulaParsed: json,
                permissionsText: row["permissionsText"],
                memo: row["memo"],
                rulePos: parseFloat(row["rulePos"])
            }
        });

        const factory = new RowsFactory();
        const atomicRules = new RulesFactory().createLintedRules(rawResources, rawRules, new Map(), undefined);
        const rows = factory.atomicRulesToCSVRows(atomicRules);

        const csvString = Papa.unparse(rows);
        const destPath = path.join(__dirname, '../out', 'permissions.csv');
        fs.writeFileSync(destPath, csvString, 'utf8');
    });

    it("Generates an ODS document and triggers browser download via exportRules", async () => {
        let clicked = false;
        let downloadedFilename = "";

        // Minimal browser global stubs for Node test environment
        (globalThis as any).URL = {
            createObjectURL: () => "blob:mock-url",
            revokeObjectURL: () => {}
        };
        (globalThis as any).document = {
            createElement: () => ({
                href: "",
                set download(name: string) { downloadedFilename = name; },
                click: () => { clicked = true; }
            }),
            body: {
                appendChild: () => {},
                removeChild: () => {}
            }
        };

        const mockDocApi = {
            fetchTable: async (tableId: string) => {
                switch (tableId) {
                    case "_grist_ACLResources":
                        return {id: [2], tableId: ["Items"], colIds: ["*"]};
                    case "_grist_ACLRules":
                        return {
                            id: [1],
                            resource: [2],
                            aclFormula: ["true"],
                            aclFormulaParsed: ['["Const", true]'],
                            permissionsText: ["+R"],
                            memo: ["Test"],
                            rulePos: [1],
                            userAttributes: [""],
                        };
                    case "_grist_Tables":
                        return {
                            id: [],
                        };
                    case "_grist_Tables_column":
                        return {
                            id: [],
                        };
                    default:
                        throw Error(tableId);
                }
            }
        } as unknown as grist.GristDocAPI;


        const exporter = new RulesExporter();
        const rowsWithHeader = await exporter.buildRows(mockDocApi);
        await exportRules(rowsWithHeader);

        expect(clicked).toEqual(true);
        expect(downloadedFilename).toEqual("atomic_rules.ods");

        // Cleanup globals
        delete (globalThis as any).document;
    });
});