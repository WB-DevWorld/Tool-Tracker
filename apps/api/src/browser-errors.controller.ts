import { Body, Controller, HttpCode, Post, UseFilters } from '@nestjs/common';
import { AllowAnonymous } from '@thallesp/nestjs-better-auth';
import { ArrayMaxSize, IsArray, Matches } from 'class-validator';

import { notePageError } from './errors/index.js';
import { body, Problem, ProblemFilter } from './workspaces/index.js';

// Only what these patterns allow: no room for a message or an address.
export class BrowserErrorInput {
  @Matches(/^[\w-]{1,60}$/)
  kind!: string;

  // The part of the app that was open, such as "tools". Never what comes
  // after it: that can name an item or be a share link.
  @Matches(/^[a-z-]{0,24}$/)
  view!: string;

  // "name _next/static/chunks/file.js:line:column", innermost first.
  @IsArray()
  @ArrayMaxSize(5)
  @Matches(
    /^(?:[\w$.<>]{1,60} )?_next\/static\/[\w./~-]{1,120}:\d{1,7}:\d{1,7}$/,
    {
      each: true,
    },
  )
  places!: string[];
}

// Anyone can send these, so they get a part of the error log's room and leave
// the rest for the app's own failures.
const A_MINUTE = 10;

// A crash of the page in someone's browser. The answer's X-Error-Number is
// the number they are shown. The welcome page can crash too, so no sign-in.
@Controller('api/v2/browser-errors')
@UseFilters(ProblemFilter)
@AllowAnonymous()
export class BrowserErrorsController {
  private since = 0;
  private count = 0;

  @Post()
  @HttpCode(204)
  report(@Body(body) input: BrowserErrorInput) {
    if (Date.now() - this.since >= 60_000) {
      this.since = Date.now();
      this.count = 0;
    }
    if (++this.count > A_MINUTE) throw new Problem(429);
    notePageError(input);
  }
}
