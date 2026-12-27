/// <reference path="../src/grist.d.ts" />
import {exportRules, RulesExporter} from "../src/grist-atomic-rules";
import {expect, mockFn, mockObject} from "earl";

describe("RulesExporter", () => {
    it("Fetches tables from GristDocAPI and builds rows", async () => {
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
                            memo: ["Read all"],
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
        const rows = await exporter.buildRows(mockDocApi);

        expect(rows[0]).toEqual(["N", "User", "Action", "Table", "Column", "Expression", "Status", "Memo", "Linter", "ParentRule"]);
        expect(rows[1]).toEqual(["1", "*", "Read", "Items", "*", "true", "✅", "Read all", "GAR140 GAR610", "Items[*]/true/__+R______"]);
    });

    it("Handles empty aclFormulaParsed strings in buildRows", async () => {
        const mockDocApi = {
            fetchTable: async (tableId: string) => {
                switch (tableId) {
                    case "_grist_ACLResources":
                        return {id: [2], tableId: ["Items"], colIds: ["*"]};
                    case "_grist_ACLRules":
                        return {
                            id: [1],
                            resource: [2],
                            aclFormula: [""], // no formula
                            aclFormulaParsed: [""], // no formula
                            permissionsText: ["+R"],
                            memo: ["Empty formula"],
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
        const rows = await exporter.buildRows(mockDocApi);

        expect(rows[0]).toEqual(["N", "User", "Action", "Table", "Column", "Expression", "Status", "Memo", "Linter", "ParentRule"]);
        expect(rows[1]).toEqual(["1", "*", "Read", "Items", "*", "*", "✅", "Empty formula", "GAR140", "Items[*]//__+R______"]);
    });

    it("covers RulesExporter and exportRules", async () => {
        const mockDocApi = {
            fetchTable: async (tableId: string) => {
                switch (tableId) {
                    case "_grist_ACLResources":
                        return {id: [2], tableId: ["Table1"], colIds: ["*"]};
                    case "_grist_ACLRules":
                        return {
                            id: [1],
                            resource: [2],
                            aclFormula: ["true"],
                            aclFormulaParsed: ['["Const", true]'],
                            permissionsText: ["+R"],
                            memo: ["memo"],
                            rulePos: .2,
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
            },
        } as any;

        const exporter = new RulesExporter();
        const rows = await exporter.buildRows(mockDocApi);
        expect(rows).toEqual([
            ['N',      'User', 'Action', 'Table', 'Column', 'Expression', 'Status', 'Memo', 'Linter', "ParentRule"],
            ['1',      '*', 'Read',   'Table1', '*',      'true', '✅',     'memo', 'GAR140 GAR610', "Table1[*]/true/__+R______"],
            ['2', 'user.Access == EDITOR', 'Create', '*', '*', '*', '✅', 'fixed default rules (EDITOR)', '', "*[*]/user.Access == EDITOR/+C+R+U+D__"],
            ['3', 'user.Access == EDITOR', 'Read', '*', '*', '*', '✅', 'fixed default rules (EDITOR)', '', "*[*]/user.Access == EDITOR/+C+R+U+D__"],
            ['4', 'user.Access == EDITOR', 'Update', '*', '*', '*', '✅', 'fixed default rules (EDITOR)', '', "*[*]/user.Access == EDITOR/+C+R+U+D__"],
            ['5', 'user.Access == EDITOR', 'Delete', '*', '*', '*', '✅', 'fixed default rules (EDITOR)', '', "*[*]/user.Access == EDITOR/+C+R+U+D__"],
            ['6', 'user.Access == OWNER', 'Create', '*', '*', '*', '✅', 'fixed default rules (OWNER)', '', "*[*]/user.Access == OWNER/+C+R+U+D__"],
            ['7', 'user.Access == OWNER', 'Read', '*', '*', '*', '✅', 'fixed default rules (OWNER)', '', "*[*]/user.Access == OWNER/+C+R+U+D__"],
            ['8', 'user.Access == OWNER', 'Update', '*', '*', '*', '✅', 'fixed default rules (OWNER)', '', "*[*]/user.Access == OWNER/+C+R+U+D__"],
            ['9', 'user.Access == OWNER', 'Delete', '*', '*', '*', '✅', 'fixed default rules (OWNER)', '', "*[*]/user.Access == OWNER/+C+R+U+D__"],
            ['10', 'user.Access == VIEWER', 'Create', '*', '*', '*', '❌', 'fixed default rules (VIEWER)', '', "*[*]/user.Access == VIEWER/-C+R-U-D__"],
            ['11', 'user.Access == VIEWER', 'Read', '*', '*', '*', '✅', 'fixed default rules (VIEWER)', '', "*[*]/user.Access == VIEWER/-C+R-U-D__"],
            ['12', 'user.Access == VIEWER', 'Update', '*', '*', '*', '❌', 'fixed default rules (VIEWER)', '', "*[*]/user.Access == VIEWER/-C+R-U-D__"],
            ['13', 'user.Access == VIEWER', 'Delete', '*', '*', '*', '❌', 'fixed default rules (VIEWER)', '', "*[*]/user.Access == VIEWER/-C+R-U-D__"],
            ['14', '*', 'Create', '*', '*', '*', '❌', 'fixed default rules (all)', '', "*[*]//-C-R-U-D__"],
            ['15', '*', 'Read', '*', '*', '*', '❌', 'fixed default rules (all)', '', "*[*]//-C-R-U-D__"],
            ['16', '*', 'Update', '*', '*', '*', '❌', 'fixed default rules (all)', '', "*[*]//-C-R-U-D__"],
            ['17', '*', 'Delete', '*', '*', '*', '❌', 'fixed default rules (all)', '', "*[*]//-C-R-U-D__"]
        ]);
    });

    it("covers RulesExporter and exportRules", async () => {
        const docApi = mockObject<grist.GristDocAPI>({
            fetchTable: mockFn(async (tableName: string) => {
                switch (tableName) {
                    case "_grist_ACLResources":
                        return { id: [], tableId: [], colIds: [] } as unknown as grist.TableData;
                    case "_grist_ACLRules":
                            return { id: [], resource: [], aclFormula: [], aclFormulaParsed: [], permissionsText: [], memo: [], rulePos: [], userAttributes: [] } as unknown as grist.TableData;
                    case "_grist_Tables":
                            return { id: [], tableId: [] } as unknown as grist.TableData;
                    case "_grist_Tables_column":
                            return { id: [], parentId: [], colId: [], type: [], widgetOptions: [] } as unknown as grist.TableData;
                    default:
                        throw new Error(`Unexpected table ${tableName}`);
                }
            }),
        });

        // Stub minimal DOM and URL globals if running in Node
        const origDocument = (globalThis as any).document;
        const origCreateObjectURL = URL.createObjectURL;
        const origRevokeObjectURL = URL.revokeObjectURL;

        const fakeLink = { href: "", download: "", click: mockFn(() => {}) };
        (globalThis as any).document = {
            createElement: () => fakeLink,
            body: { appendChild: () => {}, removeChild: () => {} },
        };
        URL.createObjectURL = () => "blob:mock";
        URL.revokeObjectURL = () => {};

        try {
            const exporter = new RulesExporter();
            const rows = await exporter.buildRows(docApi);
            expect(rows.length).toBeGreaterThan(1);

            await exportRules(rows);
            expect(fakeLink.click).toHaveBeenCalledTimes(1);
        } finally {
            (globalThis as any).document = origDocument;
            URL.createObjectURL = origCreateObjectURL;
            URL.revokeObjectURL = origRevokeObjectURL;
        }
    });
});