import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CalculationLog, CalculationStatus, CalculationType } from './entities/calculation-log.entity';
import { DatabaseService } from '../database/database.service';
import { scopeWhere, type RequestScope } from '../company-scope/request-scope';

@Injectable()
export class SystemLogsService {
    constructor(
        @InjectRepository(CalculationLog)
        private logsRepository: Repository<CalculationLog>,
        private readonly databaseService: DatabaseService,
    ) { }

    async createLog(
        tenantId: string,
        type: CalculationType,
        payload: any,
        triggeredBy: string
    ): Promise<CalculationLog> {
        const log = this.logsRepository.create({
            tenant_id: tenantId,
            type,
            status: CalculationStatus.QUEUED,
            payload,
            triggered_by: triggeredBy,
            started_at: new Date()
        });
        return this.logsRepository.save(log);
    }

    async updateLogStatus(id: string, status: CalculationStatus, result: any | null = null, error: string | null = null): Promise<CalculationLog | null> {
        const log = await this.logsRepository.findOne({ where: { id } });
        if (!log) return null;

        log.status = status;
        if (result) log.result = result;
        if (error) log.error_message = error;

        if (status === CalculationStatus.COMPLETED || status === CalculationStatus.FAILED) {
            log.completed_at = new Date();
        }

        return this.logsRepository.save(log);
    }

    async cleanupStuckJobs(tenantId: string): Promise<void> {
        // Update all QUEUED/PROCESSING/PENDING to FAILED
        await this.logsRepository.createQueryBuilder()
            .update(CalculationLog)
            .set({
                status: CalculationStatus.FAILED,
                error_message: 'Force cleaned by admin',
                completed_at: new Date()
            })
            .where("status IN (:...statuses)", { statuses: [CalculationStatus.QUEUED, CalculationStatus.PROCESSING, CalculationStatus.PENDING] })
            .andWhere('tenant_id = :tenantId', { tenantId })
            .execute();
    }

    async findAll(tenantId: string, type?: CalculationType, statuses?: CalculationStatus[], limit: number = 50, scope?: RequestScope): Promise<any[]> {
        // 1. Get standard calculation logs
        const query = this.logsRepository.createQueryBuilder('log')
            .where('log.tenant_id = :tenantId', { tenantId })
            .orderBy('log.started_at', 'DESC');

        if (type && type !== CalculationType.PAYROLL) {
            query.andWhere('log.type = :type', { type });
        }

        if (statuses && statuses.length > 0) {
            query.andWhere('log.status IN (:...statuses)', { statuses });
        }

        query.take(limit);
        const standardLogs = await query.getMany();

        // 2. Get Payroll Runs (if type is 'PAYROLL' or undefined)
        let payrollLogs: any[] = [];
        if (!type || type === CalculationType.PAYROLL) {
            try {
                const connection = await this.databaseService.getTenantConnectionById(tenantId);

                console.log(`[SystemLogs] Fetching payroll logs for tenant: ${tenantId}`);
                const safeLimit = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.min(Math.floor(Number(limit)), 500) : 50;
                // Payroll runs of the request's companies and branches (rule 16).
                const runParams: unknown[] = [safeLimit];
                const runWhere = scopeWhere(scope, 'pr', runParams);
                const payrollRuns = await connection.query(
                    `SELECT * FROM payroll_runs pr WHERE true${runWhere} ORDER BY COALESCE(pr.run_at, pr.completed_at) DESC NULLS LAST LIMIT $1`,
                    runParams,
                );
                console.log(`[SystemLogs] Found ${payrollRuns.length} payroll runs`);

                payrollLogs = payrollRuns.map(run => {
                    // Determine trigger type
                    const isAuto = run.created_by === 'system-auto' || !run.created_by;
                    const trigger = isAuto ? 'Automatic' : 'Manual';

                    // Map status to Enum
                    let status = CalculationStatus.PENDING;
                    if (run.status === 'processing') status = CalculationStatus.PROCESSING;
                    if (run.status === 'completed') status = CalculationStatus.COMPLETED;
                    if (run.status === 'failed') status = CalculationStatus.FAILED;

                    return {
                        id: run.id,
                        tenant_id: tenantId,
                        type: CalculationType.PAYROLL,
                        status: status,
                        payload: { month: run.month, year: run.year },
                        result: {
                            total_employees: run.total_employees,
                            total_gross: run.total_gross,
                            total_net: run.total_net,
                            message: run.status_message // Message often contains skipped info
                        },
                        triggered_by: trigger,
                        // payroll_runs has run_at (no created_at).
                        started_at: run.run_at ?? run.completed_at ?? null,
                        completed_at: run.completed_at ?? null,
                        error_message: status === CalculationStatus.FAILED ? run.status_message : null
                    };
                });

                // Apply status filter in memory since we fetched simplified
                if (statuses && statuses.length > 0) {
                    payrollLogs = payrollLogs.filter(log => statuses.includes(log.status));
                }

            } catch (e) {
                console.error("Error fetching payroll logs:", e);
            }
        }

        // 3. Merge and Sort
        const allLogs = [...standardLogs, ...payrollLogs];
        allLogs.sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime());

        return allLogs.slice(0, limit);
    }

    async findOne(id: string, tenantId?: string): Promise<any | null> {
        // Only this tenant's job logs.
        let log: any = await this.logsRepository.findOne({ where: tenantId ? { id, tenant_id: tenantId } : { id } });
        if (log) return log;

        // Try Payroll Runs if tenantId provided
        if (tenantId) {
            try {
                const connection = await this.databaseService.getTenantConnectionById(tenantId);
                const runs = await connection.query(`SELECT * FROM payroll_runs WHERE id = $1`, [id]);

                if (runs && runs.length > 0) {
                    const run = runs[0];
                    const isAuto = run.created_by === 'system-auto' || !run.created_by;

                    let status = CalculationStatus.PENDING;
                    if (run.status === 'processing') status = CalculationStatus.PROCESSING;
                    if (run.status === 'completed') status = CalculationStatus.COMPLETED;
                    if (run.status === 'failed') status = CalculationStatus.FAILED;

                    return {
                        id: run.id,
                        tenant_id: tenantId,
                        type: CalculationType.PAYROLL,
                        status: status,
                        payload: { month: run.month, year: run.year },
                        result: {
                            total_employees: run.total_employees,
                            total_gross: run.total_gross,
                            total_net: run.total_net,
                            message: run.status_message
                        },
                        triggered_by: isAuto ? 'Automatic' : 'Manual',
                        // payroll_runs has run_at (no created_at).
                        started_at: run.run_at ?? run.completed_at ?? null,
                        completed_at: run.completed_at ?? null,
                        error_message: status === CalculationStatus.FAILED ? run.status_message : null
                    };
                }
            } catch (e) {
                console.error("Error finding payroll run:", e);
            }
        }

        return null;
    }

    // Server Logs Proxy
    async getServerLogs(lines: number = 100): Promise<string> {
        try {
            // Call Python service
            // Assuming hardcoded URL for now as per previous steps
            const pythonUrl = process.env.CALCULATION_SERVICE_URL || 'http://localhost:8000';
            const safeLines = Number.isFinite(Number(lines)) && Number(lines) > 0 ? Math.min(Math.floor(Number(lines)), 2000) : 100;
            const response = await fetch(`${pythonUrl}/api/system/logs?lines=${safeLines}`);

            if (!response.ok) {
                return `Error fetching logs: ${response.statusText}`;
            }

            return await response.text();
        } catch (error) {
            return `Failed to connect to log server: ${error.message}`;
        }
    }
}
