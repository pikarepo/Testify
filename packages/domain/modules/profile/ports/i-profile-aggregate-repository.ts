import type { emailType, Id } from 'app-shared';
import type { ProfileAggregate } from '../profile.aggregate';

export interface IProfileAggregateRepository {
  create(profile: ProfileAggregate): Promise<void>;
  delete(id: Id): Promise<void>;
  exists(id: Id): Promise<boolean>;
  findByEmail(email: emailType): Promise<ProfileAggregate | null>;
  findById(id: Id): Promise<ProfileAggregate | null>;
  save(profile: ProfileAggregate): Promise<void>;
}
