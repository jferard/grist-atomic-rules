/// <reference path="../src/grist.d.ts" />
import {expect} from 'earl';
import path from 'node:path';
import fs from 'node:fs';
import Papa from 'papaparse';
import {loadCSV} from "./tests_helper";
import {
    LitteralTranslator,
    Node,
    NodeCleaner,
    RawACLRule,
    RawACLRuleProcessor,
    RawNodeFactory,
    RawResource,
    Resource,
    RowsFactory
} from "../src/grist-atomic-rules";

describe("NodeCleaner & LitteralTranslator", () => {
    const PERMISSIONS = ["And",
        ["Or",
            ["In", ["Attr", ["Attr", ["Name", "user"], "Team"], "PROFIL_CODE"], ["List", ["Const", "WSER"]]],
            ["And", ["Eq", ["Attr", ["Attr", ["Name", "user"], "Team"], "PROFIL_CODE"], ["Const", "VSER"]],
                ["Gt", ["Attr", ["Attr", ["Name", "user"], "Team"], "DELEGATION"],
                    ["Attr", ["Name", "rec"], "ISER_DELEGATION"]]]],
        ["Eq", ["Attr", ["Name", "rec"], "SERVICE"], ["Attr", ["Attr", ["Name", "user"], "Team"], "SERVICE"]],
        ["Not", ["Attr", ["Name", "rec"], "IDIR_SIGN_DATE"]],
        ["Is", ["Attr", ["Name", "newRec"], "ISER_SIGN_DATE"], ["Const", null]]
    ];


    it("Should expand then reduce", () => {
        const factory = new RawNodeFactory();
        const cleaner = new NodeCleaner();
        const translator = new LitteralTranslator();

        const rawNode = factory.toRawNode(PERMISSIONS);
        const node = translator.replaceLitterals(rawNode);
        const finalNode = cleaner.cleanNode(node);

        expect(finalNode).toEqual(new Node("Or", [
            new Node("And", [
                {value: "user.Team.PROFIL_CODE == WSER", objDeps: new Set(["user"])},
                {value: "rec.SERVICE == user.Team.SERVICE", objDeps: new Set(["rec", "user"])},
                {value: "not (rec.IDIR_SIGN_DATE)", objDeps: new Set(["rec"])},
                {value: "newRec.ISER_SIGN_DATE is null", objDeps: new Set(["newRec"])},
            ]),
            new Node("And", [
                {value: "user.Team.PROFIL_CODE == VSER", objDeps: new Set(["user"])},
                {value: "user.Team.DELEGATION > rec.ISER_DELEGATION", objDeps: new Set(["rec", "user"])},
                {value: "rec.SERVICE == user.Team.SERVICE", objDeps: new Set(["rec", "user"])},
                {value: "not (rec.IDIR_SIGN_DATE)", objDeps: new Set(["rec"])},
                {value: "newRec.ISER_SIGN_DATE is null", objDeps: new Set(["newRec"])},
            ]),
        ]));
    });

    it("décomposition d’une règle avec plusieurs colonnes", () => {
        const rawACLRule: RawACLRule = {
            resource: 1,
            aclFormulaParsed: PERMISSIONS,
            permissionsText: "+CD-U",
            memo: "memo",
            rulePos: 1.0
        };

        const resource = new Resource("foo", ["bar", "baz"]);
        const resourceById = new Map<number, Resource>([[1, resource]]);
        const processor = RawACLRuleProcessor.create(resourceById);

        const result = processor.processRawRule(rawACLRule);
        expect(result.length).toEqual(4);
        for (const r of result) {
            expect(r.resource.tableId).toEqual("foo");
            expect(["bar", "baz"]).toInclude(r.resource.colId);
            expect(r.memo).toEqual("memo");
            expect(r.pos).toEqual(1.0);
        }
    });
});

describe("RulesExporter", () => {
    it("Should load CSV", () => {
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
                aclFormulaParsed: json,
                permissionsText: row["permissionsText"],
                memo: row["memo"],
                rulePos: parseFloat(row["rulePos"])
            }
        });

        const rowsFactory = new RowsFactory();
        let rows = rowsFactory.createRows(rawResources, rawRules);

        const csvString = Papa.unparse(rows);
        const destPath = path.join(__dirname, '../out', 'permissions.csv');
        fs.writeFileSync(destPath, csvString, 'utf8');
    });
});