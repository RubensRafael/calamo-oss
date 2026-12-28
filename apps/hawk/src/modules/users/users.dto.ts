import { z } from 'zod';

export const CreateUserDtoSchema = z.object({
  firstName: z.string(),
  lastName: z.string(),
  email: z.email(),
  password: z
    .string()
    .min(8)
    .regex(/[A-Z]/, {
      message: 'Password must contain at least one uppercase letter',
    })
    .regex(/\d/, { message: 'Password must contain at least one number' }),
});

export type CreateUserDto = z.infer<typeof CreateUserDtoSchema>;

export const UpdateUserDtoSchema = z.object({
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  email: z.email().optional(),
});

export type UpdateUserDto = z.infer<typeof UpdateUserDtoSchema>;
