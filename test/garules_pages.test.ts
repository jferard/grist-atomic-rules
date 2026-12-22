import * as fs from "fs";
import * as path from "path";
import {expect, mockObject} from "earl";
import {JSDOM} from "jsdom";
import {ACLRule, AtomicRule, LintResult, OneColResource, Permission, RawNode,} from "../src/garules-common";
import {GARHTMLPageHandler} from "../src/garules-page";
import {lintInfoMissingMemo} from "../src/garules-lint";

describe("GARHTMLPageHandler", () => {
    const htmlPath = path.resolve(__dirname, "../src/garules-widget.html");
    const htmlContent = fs.readFileSync(htmlPath, "utf-8");

    function setupDom(): Document {
        const dom = new JSDOM(htmlContent);
        (global as any).document = dom.window.document;
        return dom.window.document;
    }

    it("covers showSummary for 0, 1, and multiple rules", () => {
        const doc = setupDom();

        new GARHTMLPageHandler(doc, []).showSummary();
        expect(doc.getElementById("rules-count")!.textContent).toEqual("No atomic rule found.");

        new GARHTMLPageHandler(doc, [mockObject<AtomicRule>()]).showSummary();
        expect(doc.getElementById("rules-count")!.textContent).toEqual("One atomic rule found.");

        new GARHTMLPageHandler(doc, Array.from({length: 10}, (_) => mockObject<AtomicRule>())).showSummary();
        expect(doc.getElementById("rules-count")!.textContent).toEqual("10 atomic rules found.");
    });


    it("covers addRulesToTable, addFilters, checkboxes, All/Clear buttons, and RulesMatcher", () => {
        const doc = setupDom();

        let user1 = {
            value: "user.Email == 'a'",
            objDeps: new Set(["user"]),
            node: mockObject<RawNode>()
        };
        const rec1 = {value: "rec.X == 1", objDeps: new Set(["rec"]), node: mockObject<RawNode>()};

        let rule1 = new AtomicRule(
            [user1],
            Permission.of("R", true),
            new OneColResource("Table1", "Col1"), [rec1], mockObject<ACLRule>({
                memo: "",
                rulePos: 1
            }),
            new Set([new LintResult(lintInfoMissingMemo, [])])
        );

        let rule2 = new AtomicRule([], Permission.of("R", true), new OneColResource("Table1", "*"), [], mockObject<ACLRule>({
            memo: "test memo",
            rulePos: 2
        }), new Set([]));
        const rules = [rule1, rule2];

        const handler = new GARHTMLPageHandler(doc, rules);
        handler.addRulesToTable();
        handler.addFilters();

        const rows = doc.querySelectorAll("#atomic-rules-table tbody tr");
        expect(rows.length).toEqual(2);

        const filterDetails = doc.querySelectorAll("details.filter");
        expect(filterDetails.length).toEqual(8);

        // Verify all rows are visible
        expect((rows[0] as HTMLElement).hidden).toEqual(false);
        expect((rows[1] as HTMLElement).hidden).toEqual(false);

        filterDetails.forEach((details) => {
            const buttons = details.querySelectorAll("button");
            const clearBtn = buttons[1];
            clearBtn.click();
        });

        // Verify all rows are masked
        expect((rows[0] as HTMLElement).hidden).toEqual(true);
        expect((rows[1] as HTMLElement).hidden).toEqual(true);

        filterDetails.forEach((details) => {
            const buttons = details.querySelectorAll("button");
            const allBtn = buttons[0];
            allBtn.click();
        });

        // Verify all rows are visible again
        expect((rows[0] as HTMLElement).hidden).toEqual(false);
        expect((rows[1] as HTMLElement).hidden).toEqual(false);
    });
});
