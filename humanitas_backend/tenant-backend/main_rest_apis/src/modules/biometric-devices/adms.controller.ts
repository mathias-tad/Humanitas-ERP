import { Controller, Get, Post, Query, Body, Req, Res, Logger } from '@nestjs/common';
import { AdmsService } from './adms.service';
import type { Request, Response } from 'express';

/**
 * ZKTeco ADMS / PUSH endpoints (/iclock, outside the API prefix). Two dialects:
 * - attendance firmware (PUSH 2.x, DeviceType=att): handshake on GET cdata?options=all, ATTLOG uploads;
 * - access-control firmware (Security PUSH 3.x, DeviceType=acc, e.g. SpeedFace / ProFace):
 *   cdata?options=all, then POST /iclock/registry, GET /iclock/push, polling on getrequest,
 *   events on POST cdata?table=rtlog. A missing route makes the device show "not connected".
 * Every answer is plain text; devices read the body line by line.
 */
@Controller('iclock')
export class AdmsController {
    private readonly logger = new Logger(AdmsController.name);

    constructor(private readonly admsService: AdmsService) { }

    private ip(req: Request): string {
        return String((req.headers['x-forwarded-for'] as string) || req.ip || '').split(',')[0].trim();
    }

    private text(res: Response, body: string) {
        // Plain text, as the firmware expects (it does not parse HTML or JSON).
        return res.status(200).header('Content-Type', 'text/plain;charset=UTF-8').send(body);
    }

    /**
     * Device Handshake & Data Push
     * Endpoint: /iclock/cdata
     */
    @Get('cdata')
    async handshake(
        @Query('SN') sn: string,
        @Query('options') options: string,
        @Query('pushver') pushver: string,
        @Query('DeviceType') deviceType: string,
        @Req() req: Request,
        @Res() res: Response
    ) {
        const tenantInfo = await this.admsService.resolveTenant(req, sn);
        if (options && options === 'all') {
            const response = await this.admsService.handleHandshake(sn, this.ip(req), tenantInfo, options, { pushver, deviceType });
            return this.text(res, response);
        }
        return this.text(res, 'OK');
    }

    @Post('cdata')
    async receiveData(
        @Query('SN') sn: string,
        @Query('table') table: string,
        @Query('tablename') tablename: string,
        @Body() body: string | Record<string, any>,
        @Req() req: Request,
        @Res() res: Response
    ) {
        const tenantInfo = await this.admsService.resolveTenant(req, sn);
        const rawData = typeof body === 'object' ? JSON.stringify(body) : String(body || '');

        const result = await this.admsService.receiveData(sn, table, rawData, this.ip(req), tenantInfo, tablename);
        return this.text(res, result);
    }

    /**
     * Security PUSH registration: POST /iclock/registry?SN={sn} with the device's parameters.
     * Answers "RegistryCode=..." once an administrator has authorized the device, 406 until then.
     */
    @Post('registry')
    async registry(
        @Query('SN') sn: string,
        @Body() body: string | Record<string, any>,
        @Req() req: Request,
        @Res() res: Response
    ) {
        const tenantInfo = await this.admsService.resolveTenant(req, sn);
        const rawData = typeof body === 'object' ? JSON.stringify(body) : String(body || '');
        return this.text(res, await this.admsService.registry(sn, this.ip(req), tenantInfo, rawData));
    }

    /** Security PUSH configuration download: GET (or POST) /iclock/push?SN={sn}. */
    @Get('push')
    async pushGet(@Query('SN') sn: string, @Req() req: Request, @Res() res: Response) {
        const tenantInfo = await this.admsService.resolveTenant(req, sn);
        return this.text(res, await this.admsService.push(sn, this.ip(req), tenantInfo));
    }

    @Post('push')
    async pushPost(@Query('SN') sn: string, @Req() req: Request, @Res() res: Response) {
        const tenantInfo = await this.admsService.resolveTenant(req, sn);
        return this.text(res, await this.admsService.push(sn, this.ip(req), tenantInfo));
    }

    /** Keep-alive while a long upload runs: GET /iclock/ping?SN={sn}. */
    @Get('ping')
    async ping(@Query('SN') sn: string, @Req() req: Request, @Res() res: Response) {
        const tenantInfo = await this.admsService.resolveTenant(req, sn);
        await this.admsService.heartbeat(sn, this.ip(req), tenantInfo);
        return this.text(res, 'OK');
    }

    /** Answers to data queries the server asked for (DATA QUERY commands): acknowledged with the count. */
    @Post('querydata')
    async queryData(
        @Query('SN') sn: string,
        @Query('tablename') tablename: string,
        @Query('cmdid') cmdId: string,
        @Body() body: string | Record<string, any>,
        @Req() req: Request,
        @Res() res: Response
    ) {
        const tenantInfo = await this.admsService.resolveTenant(req, sn);
        const rawData = typeof body === 'object' ? JSON.stringify(body) : String(body || '');
        // cmdid names the DATA QUERY command this answers (the check of the terminal's users).
        const result = await this.admsService.receiveData(sn, 'tabledata', rawData, this.ip(req), tenantInfo, tablename || 'data', { cmdId: cmdId || null });
        return this.text(res, result);
    }

    /**
     * Device Command Polling
     * Endpoint: /iclock/getrequest?SN={sn}
     */
    @Get('getrequest')
    async getRequest(@Query('SN') sn: string, @Query('INFO') info: string, @Req() req: Request, @Res() res: Response) {
        const tenantInfo = await this.admsService.resolveTenant(req, sn);
        const result = await this.admsService.getCommands(sn, tenantInfo, this.ip(req), info);
        return this.text(res, result);
    }

    /**
     * Command Result Reporting
     * Endpoint: /iclock/devicecmd?SN={sn}
     */
    @Post('devicecmd')
    async deviceCmd(
        @Query('SN') sn: string,
        @Body() body: string | Record<string, any>,
        @Req() req: Request,
        @Res() res: Response
    ) {
        const tenantInfo = await this.admsService.resolveTenant(req, sn);
        const rawData = typeof body === 'object' ? JSON.stringify(body) : String(body || '');
        const result = await this.admsService.receiveCmdResult(sn, rawData, tenantInfo);
        return this.text(res, result);
    }
}
