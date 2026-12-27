/// <reference path="../src/grist.d.ts" />
import {expect, mockFn, mockObject} from "earl";

import {RulesFactory} from "../src/grist-atomic-rules";

describe("RulesFactory", () => {
    it("covers RulesFactory with empty aclFormulaParsed", async () => {
        const mockDocApi = {
            fetchTable: async (tableId: string): Promise<grist.TableData> => {
                switch (tableId) {
                    case "_grist_ACLResources":
                        return {id: [2], tableId: ["Table1"], colIds: ["*"]};
                    case "_grist_ACLRules":
                        return {
                            id: [1],
                            resource: [2],
                            aclFormula: [""],
                            aclFormulaParsed: [""],
                            permissionsText: ["+R"],
                            memo: ["ok"],
                            rulePos: [0.5],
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

        const factory = new RulesFactory();
        const rules = await factory.createAtomicRules(mockDocApi);
        expect(rules[0].users).toBeEmpty();
        expect(rules[0].resource.tableId).toEqual("Table1");
        expect(rules[0].resource.colId).toEqual("*");
        expect(rules[0].recs).toBeEmpty();
        expect(rules[0].permission.code).toEqual("R");
        expect(rules[0].permission.value).toBeTruthy();
        expect(rules[0].memo).toEqual("ok");
        expect(rules[0].sortedLintCodes).toEqual(["GAR140"]);
    });

    it("covers RulesFactory.createAtomicRules", async () => {
        const docApi = mockObject<grist.GristDocAPI>({
            fetchTable: mockFn(async (tableName: string) => {
                switch (tableName) {
                    case "_grist_ACLResources":
                        return {id: [2], tableId: ["T1"], colIds: ["*"]} as unknown as grist.TableData;
                    case "_grist_ACLRules":
                        return {
                            id: [1],
                            resource: [2],
                            aclFormula: ["rec.Num == 1"],
                            aclFormulaParsed: [JSON.stringify(["Eq", ["Attr", ["Name", "rec"], "Num"], ["Const", 1]])],
                            permissionsText: ["+R"],
                            memo: ["test"],
                            rulePos: [0.52],
                            userAttributes: ["", JSON.stringify({
                                name: "Prof",
                                tableId: "T1",
                                lookupColId: "Email",
                                charId: "Email"
                            })],
                        } as unknown as grist.TableData;
                    case "_grist_Tables":
                        return {id: [1], tableId: ["T1"]} as unknown as grist.TableData;
                    case "_grist_Tables_column":
                        return {
                            id: [1],
                            parentId: [1],
                            colId: ["gristHelper_X", "sort", "Num", "Ch", "RefCol", "RefListCol", "DtCol", "UnknownCol"],
                            type: ["Text", "ManualSortPos", "Numeric", "Choice", "Ref:T1", "RefList:T1", "DateTime:UTC", "CustomType"],
                            widgetOptions: ["", "", "", JSON.stringify({choices: ["A", "B"]}), "", "", "", ""],
                        } as unknown as grist.TableData;
                    default:
                        throw new Error(`Unexpected table ${tableName}`);
                }
            }),
        });

        const factory = new RulesFactory();
        const rules = await factory.createAtomicRules(docApi);
        expect(rules.length).toEqual(17);
        expect(rules[0].sortedLintCodes).toEqual(["GAR140", "GAR630"]);
    });

    it("covers RulesFactory.readRawRules", async () => {
        const factory = new RulesFactory();
        const parsedEmpty = factory.readRawRules({
            id: [1],
            resource: [2],
            aclFormula: [""],
            aclFormulaParsed: [""],
            permissionsText: ["+R"],
            memo: [""],
            rulePos: [0.52],
            userAttributes: [""],
        } as unknown as grist.TableData);
        expect(parsedEmpty[0].aclFormulaParsed).toEqual("");
    });
});

describe("RulesFactory.findColumnsTypes", () => {
    const factory = new RulesFactory();

    it("parses DateTime:<timeZone> columns", () => {
        const tablesTable = {
            id: [2],
            tableId: ["Events"],
        } as unknown as grist.TableData;

        const columnsTable = {
            id: [1],
            parentId: [2],
            colId: ["CreatedAt"],
            type: ["DateTime:America/New_York"],
            widgetOptions: [""],
        } as unknown as grist.TableData;

        const result = factory.findColumnsTypes(tablesTable, columnsTable);
        expect(result.get("Events")?.get("CreatedAt")).toEqual({
            type: "DateTime",
            timeZone: "America/New_York",
        });
    });

    it("ignores columns with an unknown type", () => {
        const tablesTable = {
            id: [2],
            tableId: ["Events"],
        } as unknown as grist.TableData;

        const columnsTable = {
            id: [1],
            parentId: [2],
            colId: ["MysteryCol"],
            type: ["UnsupportedType"],
            widgetOptions: [""],
        } as unknown as grist.TableData;

        const result = factory.findColumnsTypes(tablesTable, columnsTable);
        expect(result.get("Events")).toEqual(undefined);
    });

    it("ignores ManualSortPos columns", () => {
        const tablesTable = {
            id: [2],
            tableId: ["T1"],
        } as unknown as grist.TableData;

        const columnsTable = {
            id: [1],
            parentId: [2],
            colId: ["manualSort"],
            type: ["ManualSortPos"],
            widgetOptions: [""],
        } as unknown as grist.TableData;

        const result = factory.findColumnsTypes(tablesTable, columnsTable);
        expect(result.get("T1")).toEqual(undefined);
    });

    it("parses Text, Numeric, Date, Int, Any, and Bool columns", () => {
        const types = ["Text", "Numeric", "Date", "Int", "Any", "Bool"] as const;
        const tablesTable = {
            id: [2],
            tableId: ["T1"],
        } as unknown as grist.TableData;
        const columnsTable = {
            id: Array.from({ length: types.length }, (_, i) => i + 1),
            parentId: Array(types.length).fill(2),
            colId: types.map((t) => `col_${t}`),
            type: [...types],
            widgetOptions: ["", "", "", "", "", ""],
        } as unknown as grist.TableData;

        const result = factory.findColumnsTypes(tablesTable, columnsTable).get("T1")!;
        for (const t of types) {
            expect(result.get(`col_${t}`)).toEqual({ type: t });
        }
    });

    it("parses Choice columns with widgetOptions choices", () => {
        const tablesTable = {
            id: [2],
            tableId: ["T1"],
        } as unknown as grist.TableData;
        const columnsTable = {
            id: [1],
            parentId: [2],
            colId: ["Status"],
            type: ["Choice"],
            widgetOptions: [JSON.stringify({ choices: ["Open", "Closed"] })],
        } as unknown as grist.TableData;

        const result = factory.findColumnsTypes(tablesTable, columnsTable);
        expect(result.get("T1")?.get("Status")).toEqual({
            type: "Choice",
            values: ["Open", "Closed"],
        });
    });

    it("parses Ref:<tableId> and RefList:<tableId> columns", () => {
        const tablesTable = {
            id: [2],
            tableId: ["T1"],
        } as unknown as grist.TableData;
        const columnsTable = {
            id: [1, 2],
            parentId: [2, 2],
            colId: ["Author", "Tags"],
            type: ["Ref:Users", "RefList:Tags"],
            widgetOptions: ["", ""],
        } as unknown as grist.TableData;

        const result = factory.findColumnsTypes(tablesTable, columnsTable).get("T1")!;
        expect(result.get("Author")).toEqual({ type: "Ref", tableId: "Users" });
        expect(result.get("Tags")).toEqual({ type: "RefList", tableId: "Tags" });
    });
});