import * as fs from "fs";
import * as path from "path";
import {expect, mockFn, mockObject} from "earl";
import {JSDOM} from "jsdom";
import {
    ACLRule,
    AtomicRule,
    LintResult,
    OneColResource,
    Permission,
    rawConst,
    RawNode,
    Resource,
} from "../src/garules-common";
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

describe("GARHTMLPageHandler uncovered lines", () => {
    function setupDOM() {
        const dom = new JSDOM(`<!DOCTYPE html><body>
            <p id="rules-count"></p>
            <table id="atomic-rules-table">
                <thead>
                    <tr>
                        <th data-filter="user">User</th>
                        <th data-filter="action">Action</th>
                        <th data-filter="table">Table</th>
                        <th data-filter="column">Column</th>
                        <th data-filter="expression">Expression</th>
                        <th data-filter="status">Status</th>
                        <th data-filter="memo">Memo</th>
                        <th data-filter="linter">Linter</th>
                        <th data-filter="unknown">Other</th>
                    </tr>
                </thead>
                <tbody></tbody>
            </table>
            <template id="acl-row-tpl">
                <tr>
                    <td data-field="parent"><button class="info-trigger"></button></td>
                    <td data-field="user"></td>
                    <td data-field="action"></td>
                    <td data-field="table"></td>
                    <td data-field="column"></td>
                    <td data-field="expression"></td>
                    <td data-field="status"></td>
                    <td data-field="memo"></td>
                    <td data-field="linter"></td>
                </tr>
            </template>
            <template id="column-filter-tpl">
                <div class="col-head">
                    <span class="col-title"></span>
                    <details class="filter">
                        <summary></summary>
                        <div class="menu">
                            <button data-action="all">All</button>
                            <button data-action="clear">Clear</button>
                        </div>
                    </details>
                </div>
            </template>
            <template id="column-filter-item-tpl">
                <label><input type="checkbox" checked /><span class="item-text"></span></label>
            </template>
            <dialog id="center-info-window">
                <button id="close-window-btn">X</button>
                <div id="info-window-body"></div>
            </dialog>
            <template id="row-detail-tpl">
                <div>
                    <span></span><span></span><span></span>
                    <span id="pR"></span><span id="pC"></span><span id="pU"></span><span id="pD"></span><span id="pS"></span>
                    <span></span>
                </div>
            </template>
        </body>`);

        const doc = dom.window.document as unknown as HTMLDocument;
        (globalThis as any).document = doc;

        const dialog = doc.getElementById("center-info-window") as any;
        dialog.showModal = mockFn(() => {});
        dialog.close = mockFn(() => {});

        return { dom, doc, dialog };
    }

    it("covers multiple lintResults spacing, unknown filter col, locked checkbox, modal dialog, and RulesMatcher", () => {
        const { dom, doc, dialog } = setupDOM();

        const lint1 = new LintResult({ code: "GAR100", level: "info", messageTemplate: "msg1" });
        const lint2 = new LintResult({ code: "GAR200", level: "warning", messageTemplate: "msg2" });

        const parentRule = new ACLRule(
            new Resource("T1", ["C1"]),
            { value: "*", objDeps: new Set(), node: rawConst("*") },
            new Set([Permission.of("R", true), Permission.of("D", false)]),
            "my memo",
            1,
            "True"
        );

        const rWithLints = new AtomicRule(
            [], Permission.of("R", true), new OneColResource("T1", "C1"),
            [], parentRule, new Set([lint1, lint2])
        );
        const rWithUsersAndRecs = new AtomicRule(
            [{ value: "user.Email == 'a'", objDeps: new Set(["user"]), node: rawConst("a") }],
            Permission.of("C", false),
            new OneColResource("T2", "C2"),
            [{ value: "rec.A == 1", objDeps: new Set(["rec"]), node: rawConst(1) }],
            parentRule
        );

        const handler = new GARHTMLPageHandler(doc, [rWithLints, rWithUsersAndRecs]);
        handler.addRulesToTable();
        handler.addFilters();
        handler.addParentRules();

        // 1. Covers multiple lintResults textNode separator (lines 111-112)
        const linterCells = doc.querySelectorAll('[data-field="linter"]');
        expect(linterCells[0].textContent).toEqual("GAR100 GAR200");

        // 2. Covers locked checkbox change event (lines 344-350)
        const userTh = doc.querySelector('th[data-filter="user"]')!;
        const lockedCheckbox = userTh.querySelector('input[disabled]') as HTMLInputElement;
        lockedCheckbox.checked = false;
        lockedCheckbox.dispatchEvent(new dom.window.Event("change"));
        expect(lockedCheckbox.checked).toEqual(true);

        // 3. Covers Clear & All buttons + RulesMatcher false branches (lines 480-481, 512-513)
        const clearBtns = doc.querySelectorAll('[data-action="clear"]');
        clearBtns.forEach(btn => (btn as HTMLButtonElement).click());

        const allBtns = doc.querySelectorAll('[data-action="all"]');
        allBtns.forEach(btn => (btn as HTMLButtonElement).click());

        // 4. Covers addParentRules modal open, outside click, close button, and non-trigger click (lines 396-464)
        const tbody = doc.querySelector("tbody")!;
        tbody.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
        expect(dialog.showModal).toHaveBeenCalledTimes(0);

        const triggerBtn = doc.querySelector(".info-trigger") as HTMLButtonElement;
        triggerBtn.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
        expect(dialog.showModal).toHaveBeenCalledTimes(1);

        // Click inside dialog body (target !== infoWindow) then outside (target === infoWindow)
        const windowBody = doc.getElementById("info-window-body")!;
        windowBody.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
        expect(dialog.close).toHaveBeenCalledTimes(0);

        dialog.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: false }));
        expect(dialog.close).toHaveBeenCalledTimes(1);

        const closeBtn = doc.getElementById("close-window-btn") as HTMLButtonElement;
        closeBtn.click();
        expect(dialog.close).toHaveBeenCalledTimes(2);
    });

    it("covers RulesMatcher when '*' is removed from user and expression filters", () => {
        const { doc } = setupDOM();
        const parentRule = new ACLRule(
            new Resource("T1", ["C1"]),
            { value: "*", objDeps: new Set(), node: rawConst("*") },
            new Set([Permission.of("R", true)]),
            "", 1, "True"
        );
        const emptyRule = new AtomicRule([], Permission.of("R", true), new OneColResource("T1", "C1"), [], parentRule);

        const handler = new GARHTMLPageHandler(doc, [emptyRule]);
        handler.addRulesToTable();
        handler.addFilters();

        const filters = (handler as any).filters;
        filters.user.chosen.delete("*");
        handler.applyFilters();
        expect((doc.querySelector("tbody tr") as HTMLTableRowElement).hidden).toEqual(true);

        filters.user.chosen.add("*");
        filters.expression.chosen.delete("*");
        handler.applyFilters();
        expect((doc.querySelector("tbody tr") as HTMLTableRowElement).hidden).toEqual(true);
    });
});
