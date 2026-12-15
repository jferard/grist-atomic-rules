import {ACLRule, AtomicRule, CrudLitteral} from "./garules-common";

type LintACLRule = (rule: ACLRule) => void;
type LintACLRuleGroup = (rules: ACLRule[]) => void;
type LintAtomicRule = (rule: AtomicRule) => void;
type LintAtomicRuleGroup = (rules: AtomicRule[]) => void;

function missingMemoLint(rule: ACLRule) {
    if (rule.memo === "") {
        rule.linterCodes.add("ACL001"); // missing memo
    }
}

function wildcardPermissionLint(rule: AtomicRule) {
    const users = rule.users;
    if (users.length === 0 && rule.permission.value) {
        rule.linterCodes.add("ACL201");
    }
}

function recNewRecLint(rule: AtomicRule) {
    switch (rule.permission.code) {
        case "C":
            if (rule.recs.some((r) => r.objDeps.has("rec"))) {
                rule.linterCodes.add("ACL101");
            }
            break;
        case "R":
            if (rule.recs.some((r) => r.objDeps.has("newRec"))) {
                rule.linterCodes.add("ACL201");
            }
            break;
        case "U":
            if (rule.recs.some((r) => r.objDeps.has("newRec")) && !rule.recs.some((r) => r.objDeps.has("rec"))) {
                rule.linterCodes.add("ACL203");
            }
            break;
        case "D":
            if (rule.recs.some((r) => r.objDeps.has("newRec"))) {
                rule.linterCodes.add("ACL201");
            }
            break;
    }
}

function unnecessaryRuleLintGroup(rules: AtomicRule[]) {
    if (rules.length === 0) {
        return;
    }

    function getOrDefault<K, V>(m: Map<K, V>, key: K, create: (k: K) => V): V {
        let value = m.get(key);
        if (value === undefined) {
            value = create(key);
            m.set(key, value);
        }
        return value;
    }

    // split into buckets
    const atomicRulesByColIdByTableIdByCRUD = new Map<CrudLitteral, Map<string, Map<string, AtomicRule[]>>>();
    rules.forEach(rule => {
        let atomicRulesByColIdByTableId: Map<string, Map<string, AtomicRule[]>> = getOrDefault(atomicRulesByColIdByTableIdByCRUD, rule.permission.code, (_) => new Map());
        if (rule.resource.tableId === "*") {
            let _atomicRulesByColId: Map<string, AtomicRule[]> = getOrDefault(atomicRulesByColIdByTableId, "*", (_) => new Map());
            for (let atomicRulesByColId of atomicRulesByColIdByTableId.values()) {
                let _atomicRules: AtomicRule[] = getOrDefault(atomicRulesByColId, "*", (_) => []);
                for (let atomicRules of atomicRulesByColId.values()) {
                    atomicRules.push(rule);
                }
            }
        } else {
            let atomicRulesByColId: Map<string, AtomicRule[]> = getOrDefault(atomicRulesByColIdByTableId, rule.resource.tableId, (_) => new Map());
            if (rule.resource.colId === "*") {
                let _atomicRules: AtomicRule[] = getOrDefault(atomicRulesByColId, rule.resource.colId, (_) => []);
                for (let atomicRules of atomicRulesByColId.values()) {
                    atomicRules.push(rule);
                }
            } else {
                let atomicRules: AtomicRule[] = getOrDefault(atomicRulesByColId, rule.resource.colId, (_) => []);
                atomicRules.push(rule);
            }
        }
    });

    const buckets = new Array<AtomicRule[]>();
    for (const atomicRulesByColIdByTableId of atomicRulesByColIdByTableIdByCRUD.values()) {
        for (const atomicRulesByColId of atomicRulesByColIdByTableId.values()) {
            for (const atomicRules of atomicRulesByColId.values()) {
                buckets.push(atomicRules);
            }
        }
    }

    let i = 0;
    for (const bucket of buckets) {
        i = i + 1;
        for (const [curIndex, curRule] of bucket.entries()) {
            // always look below
            for (const otherRule of bucket.slice(curIndex + 1)) {
                let sameResource = otherRule.resource.tableId === curRule.resource.tableId && otherRule.resource.colId === curRule.resource.colId;
                let sameUsers = otherRule.hasSameUsers(curRule);
                let sameRecs = otherRule.hasSameRecs(curRule);

                if (otherRule.permission.value === curRule.permission.value) {
                    if (sameUsers && sameRecs) {
                        if (sameResource) {
                            // this is basically the same rule!
                            otherRule.linterCodes.add("ACL206");
                            // same permission: this does not stop the investigation.
                        } else {
                            // different resource: look to what has changed
                            // is it more generic?
                            if (otherRule.resource.colId === "*" && curRule.resource.colId !== "*") {
                                // more generic column
                                curRule.linterCodes.add("ACL204");
                                // we found what we were looking for
                                break;
                            }
                            if (otherRule.resource.tableId === "*" && curRule.resource.tableId !== "*") {
                                // more generic table
                                curRule.linterCodes.add("ACL205");
                                // we found what we were looking for
                                break;
                            }
                            // same permission, different resource: this does not stop the investigation.
                        }
                    } else if (otherRule.users.length === 0 && sameRecs) {
                        // noting new
                    } else {
                        // same permission: this does not stop the investigation.
                    }
                } else {
                    if (sameResource) {
                        if (sameUsers && sameRecs) {
                            // this is basically the same rule with an opposite permission!
                            otherRule.linterCodes.add("ACL207");
                            break;
                        } else {
                            // we're talking about the same table/column
                            // we don't know if users/recs are the same (we can't check it)
                            // be serious, just break
                            break;
                        }
                    } else {
                        // we're talking about a different table/column
                        // just continue the journey
                    }
                }
            }
        }
    }
}

export class RulesLinter {
    private aclLints: Array<LintACLRule>;
    private aclGroupLints: Array<LintACLRuleGroup>;
    private atomicLints: Array<LintAtomicRule>;
    private atomicGroupLints: Array<LintAtomicRuleGroup>;

    constructor(aclLinters: Array<LintACLRule>, aclGroupLints: Array<LintACLRuleGroup>, atomicLints: Array<LintAtomicRule>, atomicGroupLints: Array<LintAtomicRuleGroup>) {
        this.aclLints = aclLinters;
        this.aclGroupLints = aclGroupLints;
        this.atomicLints = atomicLints;
        this.atomicGroupLints = atomicGroupLints;
    }

    lintRulesInPlace(rules: ACLRule[]) {
        for (const aclLint of this.aclLints) {
            for (const rule of rules) {
                aclLint(rule);
            }
        }
        for (const aclLint2 of this.aclGroupLints) {
            aclLint2(rules);
        }
    }

    lintAtomicRulesInPlace(rules: AtomicRule[]) {
        for (const atomicLint of this.atomicLints) {
            for (const rule of rules) {
                atomicLint(rule);
            }
        }
        for (const atomicLint2 of this.atomicGroupLints) {
            atomicLint2(rules);
        }
    }
}

export function createRulesLinter(): RulesLinter {
    return new RulesLinter(
        [missingMemoLint],
        [],
        [wildcardPermissionLint, recNewRecLint],
        [unnecessaryRuleLintGroup],
    );
}