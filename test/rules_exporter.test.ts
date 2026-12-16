/// <reference path="../src/grist.d.ts" />
import {RulesExporter} from "../src/grist-atomic-rules";
import {expect} from "earl";

describe("RulesExporter", () => {
    it("Fetches tables from GristDocAPI and builds rows", async () => {
        const mockDocApi = {
            fetchTable: async (tableName: string) => {
                if (tableName === "_grist_ACLResources") {
                    return {id: [2], tableId: ["Items"], colIds: ["*"]};
                }
                return {
                    id: [1],
                    resource: [2],
                    aclFormula: ["true"],
                    aclFormulaParsed: ['["Const", true]'],
                    permissionsText: ["+R"],
                    memo: ["Read all"],
                    rulePos: [1]
                };
            }
        } as unknown as grist.GristDocAPI;

        const exporter = new RulesExporter();
        const rows = await exporter.buildRows(mockDocApi);

        expect(rows[0]).toEqual(["N", "User", "Action", "Table", "Column", "Expression", "Status", "Memo", "Linter"]);
        expect(rows[1]).toEqual(["1", "*", "Read", "Items", "*", "true", "✅", "Read all", "ACL201"]);
    });

    it("Handles empty aclFormulaParsed strings in buildRows", async () => {
        const mockDocApi = {
            fetchTable: async (tableName: string) => {
                if (tableName === "_grist_ACLResources") {
                    return {id: [2], tableId: ["Items"], colIds: ["*"]};
                }
                return {
                    id: [1],
                    resource: [2],
                    aclFormula: [""], // no formula
                    aclFormulaParsed: [""], // no formula
                    permissionsText: ["+R"],
                    memo: ["Empty formula"],
                    rulePos: [1]
                };
            }
        } as unknown as grist.GristDocAPI;

        const exporter = new RulesExporter();
        const rows = await exporter.buildRows(mockDocApi);

        expect(rows[0]).toEqual(["N", "User", "Action", "Table", "Column", "Expression", "Status", "Memo", "Linter"]);
        expect(rows[1]).toEqual(["1", "*", "Read", "Items", "*", "*", "✅", "Empty formula", "ACL201"]);
    });

    it("covers RulesExporter and exportRules", async () => {
        const mockDocApi = {
            fetchTable: async (tableId: string) => {
                if (tableId === "_grist_ACLResources") {
                    return { id: [2], tableId: ["Table1"], colIds: ["*"] };
                }
                return {
                    id: [1],
                    resource: [2],
                    aclFormula: ["true"],
                    aclFormulaParsed: ['["Const", true]'],
                    permissionsText: ["+R"],
                    memo: ["memo"],
                    rulePos: .2,
                };
            },
        } as any;

        const exporter = new RulesExporter();
        const rows = await exporter.buildRows(mockDocApi);
        expect(rows).toEqual([
            ['N',      'User', 'Action', 'Table', 'Column', 'Expression', 'Status', 'Memo', 'Linter'],
            ['1',      '*', 'Read',   'Table1', '*',      'true', '✅',     'memo', 'ACL201'],
            ['2', 'user.Access == OWNER', 'Create', '*', '*', '*', '✅', 'fixed default rules (OWNER)', ''],
            ['3', 'user.Access == OWNER', 'Delete', '*', '*', '*', '✅', 'fixed default rules (OWNER)', ''],
            ['4', 'user.Access == OWNER', 'Read', '*', '*', '*', '✅', 'fixed default rules (OWNER)', ''],
            ['5', 'user.Access == OWNER', 'Update', '*', '*', '*', '✅', 'fixed default rules (OWNER)', ''],
            ['6', 'user.Access == EDITOR', 'Create', '*', '*', '*', '✅', 'fixed default rules (EDITOR)', ''],
            ['7', 'user.Access == EDITOR', 'Delete', '*', '*', '*', '✅', 'fixed default rules (EDITOR)', ''],
            ['8', 'user.Access == EDITOR', 'Read', '*', '*', '*', '✅', 'fixed default rules (EDITOR)', ''],
            ['9', 'user.Access == EDITOR', 'Update', '*', '*', '*', '✅', 'fixed default rules (EDITOR)', ''],
            ['10', 'user.Access == VIEWER', 'Create', '*', '*', '*', '❌', 'fixed default rules (VIEWER)', ''],
            ['11', 'user.Access == VIEWER', 'Delete', '*', '*', '*', '❌', 'fixed default rules (VIEWER)', ''],
            ['12', 'user.Access == VIEWER', 'Read', '*', '*', '*', '✅', 'fixed default rules (VIEWER)', ''],
            ['13', 'user.Access == VIEWER', 'Update', '*', '*', '*', '❌', 'fixed default rules (VIEWER)', ''],
            ['14', '*', 'Create', '*', '*', '*', '❌', 'fixed default rules (all)', ''],
            ['15', '*', 'Delete', '*', '*', '*', '❌', 'fixed default rules (all)', ''],
            ['16', '*', 'Read', '*', '*', '*', '❌', 'fixed default rules (all)', ''],
            ['17', '*', 'Update', '*', '*', '*', '❌', 'fixed default rules (all)', '']
        ]);
    });
});